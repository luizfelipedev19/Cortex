import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { hash } from '@node-rs/argon2';
import {
  examCardsResultSchema,
  examResultSchema,
  examSessionSchema,
  questionDetailSchema,
  trackSchema,
  tracksResponseSchema,
} from '@cortex/shared';
import type { QuestionDetail } from '@cortex/shared';
import { buildApp } from '../src/app.js';
import { createPrisma } from '../src/plugins/db.js';
import { config, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures } from './helpers/fixtures.js';

// Correções dos gates da 3a (ADR 0004 → Riscos): overflow de elapsed_ms, replay de simulado vencido,
// verso longo, rate limit, PATCH/DELETE de trilha concorrentes. O tempo é controlado por UPDATE direto
// de resumed_at/elapsed_ms (nunca sleep). Banco real: trilhas e questões próprias (fx.sfx).
let h: Harness;
const fx = new Fixtures(() => h);
const questionIds = new Set<string>();

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  const { prisma } = h;
  const trackIds = [...fx.trackIds];
  const strayQ = await prisma.question.findMany({
    where: { statementMd: { contains: fx.sfx } },
    select: { id: true },
  });
  for (const s of strayQ) questionIds.add(s.id);
  const qIds = [...questionIds];
  await prisma.exam.deleteMany({ where: { trackId: { in: trackIds } } });
  await prisma.studySession.deleteMany({ where: { trackId: { in: trackIds } } });
  for (let i = 0; i < qIds.length; i += 500) {
    const ids = qIds.slice(i, i + 500);
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.examQuestion.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  await fx.cleanup();
  await h.close();
});

const INT_MAX = 2_147_483_647;
const DAY = 86_400_000;

async function mkQuestion(topicId: string, extra: Record<string, unknown> = {}): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', {
    type: 'single',
    statementMd: `Enunciado ${fx.sfx} ${randomUUID()}`,
    options: [
      { textMd: 'opção 1', isCorrect: false },
      { textMd: 'opção 2', isCorrect: true },
    ],
    topicId,
    ...extra,
  });
  expect(res.statusCode, res.body).toBe(201);
  const q = questionDetailSchema.parse(res.json());
  questionIds.add(q.id);
  return q;
}

/** Trilha própria com um tema e `n` questões. */
async function mkScenario(n = 3) {
  const trackId = await fx.mkTrack();
  const topicId = await fx.mkTopic(trackId);
  const questions: QuestionDetail[] = [];
  for (let i = 0; i < n; i++) questions.push(await mkQuestion(topicId));
  return { trackId, topicId, questions };
}

const examBody = (trackId: string, o: Record<string, unknown> = {}) => ({
  examId: randomUUID(),
  trackId,
  mode: 'custom',
  questionCount: 2,
  timeLimitS: null,
  ...o,
});

async function startExam(trackId: string, o: Record<string, unknown> = {}): Promise<string> {
  const body = examBody(trackId, o);
  const res = await h.api('POST', '/exams', body);
  expect(res.statusCode, res.body).toBe(201);
  return body.examId;
}

/** Recua o relógio: o trecho corrente começou `agoMs` atrás. */
const rewind = (examId: string, agoMs: number, elapsedMs = 0) =>
  h.prisma.exam.update({
    where: { id: examId },
    data: { resumedAt: new Date(Date.now() - agoMs), elapsedMs },
  });

describe('simulado sem limite esquecido por 30 dias (elapsed_ms é INT)', () => {
  const stale = async () => {
    const sc = await mkScenario();
    const id = await startExam(sc.trackId);
    await rewind(id, 30 * DAY);
    return { ...sc, id };
  };
  const startAnother = async (trackId: string) => {
    const res = await h.api('POST', '/exams', examBody(trackId));
    expect(res.statusCode, res.body).toBe(201);
  };

  it('pause → 200 com elapsed ≤ INT_MAX; depois a trilha aceita outro simulado', async () => {
    const { trackId, id } = await stale();
    const res = await h.api('POST', `/exams/${id}/pause`);
    expect(res.statusCode, res.body).toBe(200);
    const s = examSessionSchema.parse(res.json());
    expect(s.status).toBe('paused');
    expect(s.clock.elapsedMs).toBeLessThanOrEqual(INT_MAX);
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id } });
    expect(row.elapsedMs).toBeLessThanOrEqual(INT_MAX);
    expect((await h.api('DELETE', `/exams/${id}`)).statusCode).toBe(204);
    await startAnother(trackId);
  });

  it('finish → 200 coerente; depois a trilha aceita outro simulado', async () => {
    const { trackId, id } = await stale();
    const res = await h.api('POST', `/exams/${id}/finish`);
    expect(res.statusCode, res.body).toBe(200);
    const r = examResultSchema.parse(res.json());
    expect(r.exam).toMatchObject({ status: 'finished', finishReason: 'submitted' });
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'finished' });
    expect(row.elapsedMs).toBeLessThanOrEqual(INT_MAX);
    await startAnother(trackId);
  });

  it('DELETE → 204 (abandona); depois a trilha aceita outro simulado', async () => {
    const { trackId, id } = await stale();
    expect((await h.api('DELETE', `/exams/${id}`)).statusCode).toBe(204);
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('abandoned');
    expect(row.elapsedMs).toBeLessThanOrEqual(INT_MAX);
    await startAnother(trackId);
  });
});

describe('replay de simulado vencido', () => {
  it('o mesmo examId devolve o exame finalizado por time_up, não in_progress', async () => {
    const { trackId } = await mkScenario();
    const body = examBody(trackId, { timeLimitS: 60 });
    const first = await h.api('POST', '/exams', body);
    expect(first.statusCode, first.body).toBe(201);
    await rewind(body.examId, 10 * 60_000);

    const again = await h.api('POST', '/exams', body);
    expect(again.statusCode, again.body).toBe(200);
    const exam = examSessionSchema.parse((again.json() as { exam: unknown }).exam);
    expect(exam).toMatchObject({ id: body.examId, status: 'finished', finishReason: 'time_up' });
    expect(exam.clock.remainingMs).toBe(0);
  });
});

describe('POST /exams/:id/cards com verso > 20000', () => {
  it('explicação de ~19.990 chars estoura o verso: skipped too_long, sem card e sem card_id', async () => {
    const trackId = await fx.mkTrack();
    const topicId = await fx.mkTopic(trackId);
    const q = await mkQuestion(topicId, { explanationMd: 'e'.repeat(19_990) });
    const id = await startExam(trackId, { questionCount: 1 });
    const wrong = q.options.find((o) => !o.isCorrect)!;
    const put = await h.api('PUT', `/exams/${id}/questions/0`, {
      selectedOptionIds: [wrong.id],
      flagged: false,
    });
    expect(put.statusCode, put.body).toBe(200);
    expect((await h.api('POST', `/exams/${id}/finish`)).statusCode).toBe(200);

    const res = await h.api('POST', `/exams/${id}/cards`, {});
    expect(res.statusCode, res.body).toBe(200);
    const r = examCardsResultSchema.parse(res.json());
    for (const c of r.cardIds) fx.cardIds.add(c);
    expect(r.created).toBe(0);
    expect(r.cardIds).toEqual([]);
    expect(r.skipped).toEqual([{ position: 0, reason: 'too_long' }]);
    expect(await h.prisma.card.count({ where: { frontMd: { contains: q.statementMd } } })).toBe(0);
    const item = await h.prisma.examQuestion.findFirstOrThrow({ where: { examId: id } });
    expect(item.cardId).toBeNull();
  });
});

describe('rate limit de POST /exams: 30/min por IP', () => {
  let app: FastifyInstance;
  let cookie: string;
  let email: string;
  const prisma = createPrisma(config);
  const ip = `10.99.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;

  beforeAll(async () => {
    email = `t_${randomUUID().slice(0, 8)}@teste.local`;
    const password = `pw-${randomUUID()}`;
    await prisma.user.create({ data: { email, displayName: 'RL', passwordHash: await hash(password) } });
    app = await buildApp(config, { prisma: createPrisma(config) });
    await app.ready();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
      remoteAddress: `10.98.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`,
    });
    expect(login.statusCode).toBe(200);
    const c = login.cookies.find((x) => x.name === 'cortex_session')!;
    cookie = `cortex_session=${encodeURIComponent(c.value)}`;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app?.close();
    await prisma.$disconnect();
  });

  it('o 31º request do mesmo IP (inclusive dryRun) responde 429', async () => {
    const send = (): Promise<LightMyRequestResponse> =>
      app.inject({
        method: 'POST',
        url: '/api/v1/exams',
        remoteAddress: ip,
        headers: { cookie },
        // Trilha inexistente: 404 barato, mas o limite conta o request do mesmo jeito.
        payload: examBody(randomUUID(), { dryRun: true }),
      });
    for (let i = 1; i <= 30; i++) {
      expect((await send()).statusCode, `request ${i}`).toBe(404);
    }
    expect((await send()).statusCode).toBe(429);
  });
});

describe('concorrência em trilhas', () => {
  it('PATCH /tracks concorrente (escala): sem 5xx e a escala final é sempre válida (15 rodadas)', async () => {
    const trackId = await fx.mkTrack();
    for (let round = 0; round < 15; round++) {
      await h.prisma.track.update({
        where: { id: trackId },
        data: { scoreMin: 100, passScore: 720, scoreMax: 1000, targetScore: null },
      });
      const results = await Promise.all([
        h.api('PATCH', `/tracks/${trackId}`, { scoreMin: 900 }),
        h.api('PATCH', `/tracks/${trackId}`, { scoreMax: 500 }),
        h.api('PATCH', `/tracks/${trackId}`, { passScore: 950 }),
      ]);
      for (const r of results) expect(r.statusCode, `rodada ${round}: ${r.body}`).toBeLessThan(500);
      const { items } = tracksResponseSchema.parse((await h.api('GET', '/tracks')).json());
      const t = trackSchema.parse(items.find((x) => x.id === trackId));
      expect(t.scoreMin, `rodada ${round}`).toBeGreaterThanOrEqual(0);
      expect(t.scoreMin).toBeLessThan(t.passScore);
      expect(t.passScore).toBeLessThanOrEqual(t.scoreMax);
      expect(t.scoreMax).toBeLessThanOrEqual(100_000);
    }
  }, 60_000);

  it('DELETE /tracks × POST /exams na mesma trilha (6 rodadas): sem 5xx e sem órfãos', async () => {
    for (let round = 0; round < 6; round++) {
      const { trackId } = await mkScenario(2);
      const [del, post] = await Promise.all([
        h.api('DELETE', `/tracks/${trackId}`),
        h.api('POST', '/exams', examBody(trackId)),
      ]);
      expect(del.statusCode, `rodada ${round} DELETE: ${del.body}`).toBeLessThan(500);
      expect(post.statusCode, `rodada ${round} POST: ${post.body}`).toBeLessThan(500);
      if (del.statusCode !== 204) expect((await h.api('DELETE', `/tracks/${trackId}`)).statusCode).toBe(204);

      expect(await h.prisma.track.count({ where: { id: trackId } })).toBe(0);
      expect(await h.prisma.exam.count({ where: { trackId } })).toBe(0);
      expect(await h.prisma.topic.count({ where: { trackId } })).toBe(0);
      if (post.statusCode === 201) {
        const examId = (post.json() as { exam: { id: string } }).exam.id;
        expect(await h.prisma.examQuestion.count({ where: { examId } })).toBe(0);
      }
    }
  }, 60_000);
});
