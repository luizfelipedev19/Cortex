import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  domainSchema,
  examsEvolutionSchema,
  localDayKey,
  progressResponseSchema,
  questionDetailSchema,
  topicSchema,
} from '@cortex/shared';
import type { ProgressResponse } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, readSettings } from './helpers/fixtures.js';

// Contrato: docs/adr/0004-mvp3.md (Status de tema, Métricas, API → Estatísticas). Banco real do usuário:
// trilha própria, tudo marcado com fx.sfx, limpeza na ordem das FKs e só do que foi criado aqui.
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
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  // Trilha do teste de teto: temas planos criados direto no banco.
  await prisma.topic.deleteMany({ where: { trackId: { in: trackIds } } });
  await fx.cleanup();
  await h.close();
});

const marker = (): string => `${fx.sfx} ${randomUUID()}`;

async function mkDomain(trackId: string, name: string, weightPercent: number): Promise<string> {
  const res = await h.api('POST', `/tracks/${trackId}/domains`, { name, weightPercent });
  expect(res.statusCode, res.body).toBe(201);
  return domainSchema.parse(res.json()).id;
}

async function mkTopic(
  trackId: string,
  o: { parentId?: string; domainId?: string } = {},
): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, name: `topic ${marker()}`, ...o });
  expect(res.statusCode, res.body).toBe(201);
  return topicSchema.parse(res.json()).id;
}

async function mkQuestion(topicId: string): Promise<string> {
  const res = await h.api('POST', '/questions', {
    type: 'single',
    statementMd: `Enunciado ${marker()}`,
    options: [
      { textMd: 'a', isCorrect: false },
      { textMd: 'b', isCorrect: true },
    ],
    topicId,
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = questionDetailSchema.parse(res.json()).id;
  questionIds.add(id);
  return id;
}

let seq = 0;
/** Tentativas em ordem cronológica (a última da lista é a mais recente). */
async function attempts(questionId: string, results: boolean[], source = 'practice'): Promise<void> {
  const base = Date.now() - 3_600_000;
  const day = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  for (const isCorrect of results) {
    seq += 1;
    await h.prisma.questionAttempt.create({
      data: {
        id: randomUUID(),
        userId: h.userId,
        questionId,
        source,
        questionVersion: 1,
        isCorrect,
        answeredAt: new Date(base + seq * 1000),
        studyDay: day,
      },
    });
  }
}

const progress = async (trackId: string): Promise<ProgressResponse> => {
  const res = await h.api('GET', `/stats/tracks/${trackId}/progress`);
  expect(res.statusCode, res.body).toBe(200);
  return progressResponseSchema.parse(res.json());
};

describe('GET /stats/tracks/:id/progress', () => {
  let trackId: string;
  let d1: string;
  let d2: string;
  const t = {} as Record<'A' | 'A1' | 'B' | 'C' | 'D' | 'E', string>;

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    d1 = await mkDomain(trackId, 'D1', 60);
    d2 = await mkDomain(trackId, 'D2', 40);
    t.A = await mkTopic(trackId, { domainId: d1 });
    t.A1 = await mkTopic(trackId, { parentId: t.A }); // herda D1
    t.B = await mkTopic(trackId, { domainId: d2 });
    t.C = await mkTopic(trackId); // sem domínio efetivo
    t.D = await mkTopic(trackId, { domainId: d2 });
    t.E = await mkTopic(trackId);

    // A: 4 questões; q1 erra→acerta, q2 acerta→erra, q3 acerta, q4 nunca.
    const [q1, q2, q3] = [await mkQuestion(t.A), await mkQuestion(t.A), await mkQuestion(t.A)];
    await mkQuestion(t.A);
    await attempts(q1, [false, true]);
    await attempts(q2, [true, false]);
    await attempts(q3, [true], 'exam');

    // B: 5 questões, todas com a última tentativa correta (+1 apagada, que não conta).
    for (let i = 0; i < 5; i++) await attempts(await mkQuestion(t.B), [false, true]);
    const gone = await mkQuestion(t.B);
    await attempts(gone, [false]);
    expect((await h.api('DELETE', `/questions/${gone}`)).statusCode).toBe(204);

    // C: 2 questões tentadas (abaixo de minAttempted).
    await attempts(await mkQuestion(t.C), [true]);
    await attempts(await mkQuestion(t.C), [false]);

    // A1: 2 cards; um maduro (21 dias) e um novo.
    const mature = await fx.createCard({ topicId: t.A1 });
    await fx.createCard({ topicId: t.A1 });
    await h.prisma.reviewItem.update({
      where: { id: mature.items[0]!.id },
      data: { state: 'review', intervalDays: 21, lastReviewedAt: new Date() },
    });

    // D: só sessão de estudo (2 min) + override manual.
    const s = await h.api('POST', '/study-sessions', {
      id: randomUUID(),
      trackId,
      topicId: t.D,
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      durationS: 120,
    });
    expect(s.statusCode, s.body).toBe(201);
    const o = await h.api('PATCH', `/topics/${t.D}`, { statusOverride: 'mastered' });
    expect(o.statusCode, o.body).toBe(200);
    expect(topicSchema.parse(o.json()).statusOverride).toBe('mastered');
  });

  it('métricas, status automático e override por tema', async () => {
    const p = await progress(trackId);
    const by = new Map(p.topics.map((x) => [x.topicId, x]));
    expect(p.topics).toHaveLength(6);

    const a = by.get(t.A)!;
    expect(a.questions).toEqual({
      total: 4,
      attempted: 3,
      coveragePct: 75,
      attempts: 5,
      correct: 3,
      lastCorrect: 2,
      accuracy: 2 / 3,
    });
    expect(a.status).toBe('reviewing');
    expect(a.statusOverride).toBeNull();
    expect(a.domainId).toBe(d1);

    const b = by.get(t.B)!;
    expect(b.questions).toMatchObject({ total: 5, attempted: 5, attempts: 10, correct: 5, lastCorrect: 5, accuracy: 1 });
    expect(b.status).toBe('mastered');

    expect(by.get(t.C)!.questions).toMatchObject({ total: 2, attempted: 2, lastCorrect: 1 });
    expect(by.get(t.C)!.domainId).toBeNull();

    const a1 = by.get(t.A1)!;
    expect(a1.domainId).toBe(d1);
    expect(a1.cards).toEqual({ total: 2, reviewed: 1, mature: 1, maturePct: 50 });
    expect(a1.status).toBe('reviewing');

    const d = by.get(t.D)!;
    expect(d.studyMs).toBe(120_000);
    expect(d.autoStatus).toBe('studying');
    expect(d.statusOverride).toBe('mastered');
    expect(d.status).toBe('mastered');

    const e = by.get(t.E)!;
    expect(e.status).toBe('not_started');
    expect(e.questions.accuracy).toBeNull();
  });

  it('limpar o override volta ao automático', async () => {
    const res = await h.api('PATCH', `/topics/${t.D}`, { statusOverride: null });
    expect(res.statusCode, res.body).toBe(200);
    const d = (await progress(trackId)).topics.find((x) => x.topicId === t.D)!;
    expect(d.status).toBe('studying');
    expect(d.statusOverride).toBeNull();
    expect((await h.api('PATCH', `/topics/${t.D}`, { statusOverride: 'bogus' })).statusCode).toBe(400);
    await h.api('PATCH', `/topics/${t.D}`, { statusOverride: 'mastered' });
  });

  it('domínios agregam pelo domínio efetivo; sem domínio vira linha própria', async () => {
    const p = await progress(trackId);
    expect(p.domains.find((x) => x.domainId === d1)).toMatchObject({ questions: 4, cards: 2, weightPercent: 60 });
    expect(p.domains.find((x) => x.domainId === d2)).toMatchObject({ questions: 5, cards: 0, weightPercent: 40 });
    expect(p.domains.find((x) => x.domainId === null)).toMatchObject({ questions: 2, cards: 0 });
  });

  it('pontos fracos: só com ≥ 3 questões tentadas, pela menor taxa de acerto', async () => {
    const p = await progress(trackId);
    expect(p.weakTopics).toEqual([t.A, t.B]); // C (2 tentadas) fica de fora
  });

  it('daysToExam no fuso das settings e sem simulado: lastScore null', async () => {
    const tz = (await readSettings(h)).timezone;
    let p = await progress(trackId);
    expect(p.track).toMatchObject({ examDate: null, daysToExam: null, lastScore: null, passScore: 720 });

    const [y, m, d] = localDayKey(new Date(), tz).split('-').map(Number) as [number, number, number];
    const examDate = new Date(Date.UTC(y, m - 1, d + 10)).toISOString().slice(0, 10);
    expect((await h.api('PATCH', `/tracks/${trackId}`, { examDate, targetScore: 800 })).statusCode).toBe(200);
    p = await progress(trackId);
    expect(p.track).toMatchObject({ examDate, daysToExam: 10, targetScore: 800 });
  });

  it('404 trilha inexistente, 400 id inválido, 401 sem cookie', async () => {
    expect((await h.api('GET', `/stats/tracks/${randomUUID()}/progress`)).statusCode).toBe(404);
    expect((await h.api('GET', '/stats/tracks/xyz/progress')).statusCode).toBe(400);
    expect((await h.anon('GET', `/stats/tracks/${trackId}/progress`)).statusCode).toBe(401);
  });

  it('mais de 2000 temas: 400 too_many_topics', async () => {
    const big = await fx.mkTrack();
    for (let i = 0; i < 2001; i += 200) {
      await h.prisma.topic.createMany({
        data: Array.from({ length: Math.min(200, 2001 - i) }, (_, k) => ({
          id: randomUUID(),
          userId: h.userId,
          trackId: big,
          name: `bulk ${fx.sfx} ${i + k}`,
        })),
      });
    }
    const res = await h.api('GET', `/stats/tracks/${big}/progress`);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'too_many_topics' });
  });
});

describe('GET /stats/tracks/:id/exams', () => {
  let trackId: string;
  const mkExam = (o: {
    status: string;
    finishedAt?: Date;
    scaled?: number;
    pct?: number;
    scaleMax?: number;
  }) =>
    h.prisma.exam.create({
      data: {
        id: randomUUID(),
        userId: h.userId,
        trackId,
        mode: 'custom',
        configJson: '{}',
        status: o.status,
        startedAt: new Date(Date.now() - 86_400_000 * 5),
        finishedAt: o.finishedAt ?? null,
        questionCount: 10,
        totalWeight: 10,
        scaleMin: 100,
        scaleMax: o.scaleMax ?? 1000,
        passScore: 720,
        scoreScaled: o.scaled ?? null,
        scorePct: o.pct ?? null,
        passed: o.scaled === undefined ? null : o.scaled >= 720,
      },
    });
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000);

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    // Fora de ordem de propósito; só os `finished` entram.
    await mkExam({ status: 'finished', finishedAt: at(1), scaled: 800, pct: 0.8 });
    await mkExam({ status: 'finished', finishedAt: at(3), scaled: 500, pct: 0.4, scaleMax: 500 });
    await mkExam({ status: 'abandoned', finishedAt: at(2) });
    await mkExam({ status: 'finished', finishedAt: at(2), scaled: 650, pct: 0.6 });
    await mkExam({ status: 'in_progress' });
  });

  it('só finished, em ordem crescente, com pct e escala de cada ponto', async () => {
    const res = await h.api('GET', `/stats/tracks/${trackId}/exams`);
    expect(res.statusCode, res.body).toBe(200);
    const { items } = examsEvolutionSchema.parse(res.json());
    expect(items.map((i) => i.scaled)).toEqual([500, 650, 800]);
    expect(items.map((i) => i.pct)).toEqual([0.4, 0.6, 0.8]);
    expect(items.map((i) => i.passed)).toEqual([false, false, true]);
    expect(items[0]).toMatchObject({ scaleMin: 100, scaleMax: 500, passScore: 720, mode: 'custom', questionCount: 10 });
    const times = items.map((i) => Date.parse(i.finishedAt));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('limit pega os mais recentes (ainda em ordem crescente); limit inválido 400', async () => {
    const res = await h.api('GET', `/stats/tracks/${trackId}/exams?limit=2`);
    expect(examsEvolutionSchema.parse(res.json()).items.map((i) => i.scaled)).toEqual([650, 800]);
    expect((await h.api('GET', `/stats/tracks/${trackId}/exams?limit=0`)).statusCode).toBe(400);
    expect((await h.api('GET', `/stats/tracks/${trackId}/exams?limit=101`)).statusCode).toBe(400);
  });

  it('lastScore do progresso = simulado finished mais recente', async () => {
    const p = await progress(trackId);
    expect(p.track.lastScore).toMatchObject({ scaled: 800, pct: 0.8, passed: true, scaleMin: 100, scaleMax: 1000 });
  });

  it('404 e 401', async () => {
    expect((await h.api('GET', `/stats/tracks/${randomUUID()}/exams`)).statusCode).toBe(404);
    expect((await h.anon('GET', `/stats/tracks/${trackId}/exams`)).statusCode).toBe(401);
  });
});
