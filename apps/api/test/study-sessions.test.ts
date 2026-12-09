import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dashboardTodaySchema,
  localDayKey,
  questionDetailSchema,
  settingsSchema,
  studySessionSchema,
  studySessionsPageSchema,
} from '@cortex/shared';
import type { DashboardToday } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, qs, readSettings } from './helpers/fixtures.js';

// Contrato: docs/adr/0004-mvp3.md (Sessões, Metas, API → Estatísticas, metas e sessões). Banco real:
// trilhas e dados próprios (fx.sfx), limpeza na ordem das FKs.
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
  if (qIds.length > 0) {
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: qIds } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: qIds } } });
    await prisma.question.deleteMany({ where: { id: { in: qIds } } });
  }
  await fx.cleanup();
  await h.close();
});

const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const HOUR = 3_600_000;

const post = (body: Record<string, unknown>) => h.api('POST', '/study-sessions', body);
const sessionBody = (trackId: string, o: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  trackId,
  startedAt: ago(2 * HOUR),
  durationS: 600,
  ...o,
});

describe('POST /study-sessions', () => {
  let trackId: string;
  let otherTrack: string;
  let topicId: string;
  let otherTopic: string;

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    otherTrack = await fx.mkTrack();
    topicId = await fx.mkTopic(trackId);
    otherTopic = await fx.mkTopic(otherTrack);
  });

  it('201 novo e 200 idempotente com o mesmo id; study_day = dia local de startedAt', async () => {
    const tz = (await readSettings(h)).timezone;
    const startedAt = ago(50 * HOUR);
    const body = sessionBody(trackId, { topicId, startedAt, note: 'cap 3' });
    const r1 = await post(body);
    expect(r1.statusCode, r1.body).toBe(201);
    const s1 = studySessionSchema.parse(r1.json());
    expect(s1).toMatchObject({ id: body.id, trackId, topicId, durationS: 600, note: 'cap 3' });
    expect(s1.studyDay).toBe(localDayKey(new Date(startedAt), tz));

    const r2 = await post({ ...body, durationS: 900, note: 'outro' });
    expect(r2.statusCode, r2.body).toBe(200);
    expect(studySessionSchema.parse(r2.json())).toEqual(s1);
    expect(await h.prisma.studySession.count({ where: { id: body.id } })).toBe(1);
  });

  it('tema de outra trilha: 400 invalid_topic; trilha inexistente: 404', async () => {
    const r = await post(sessionBody(trackId, { topicId: otherTopic }));
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'invalid_topic' });
    expect((await post(sessionBody(randomUUID()))).statusCode).toBe(404);
  });

  it('invalid_time: fim além de now + 60 s; dentro da tolerância passa', async () => {
    const r = await post(sessionBody(trackId, { startedAt: new Date(Date.now() + 5 * 60_000).toISOString() }));
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'invalid_time' });
    // 10 min de duração começando há 9 min e 30 s: termina 30 s no futuro (< 60 s).
    const ok = await post(sessionBody(trackId, { startedAt: ago(570_000), durationS: 600 }));
    expect(ok.statusCode, ok.body).toBe(201);
    const over = await post(sessionBody(trackId, { startedAt: ago(480_000), durationS: 600 }));
    expect(over.statusCode).toBe(400);
  });

  it('validação do corpo: duração 60..43200, note ≤ 500, id uuid', async () => {
    for (const bad of [
      { durationS: 59 },
      { durationS: 43_201 },
      { note: 'x'.repeat(501) },
      { id: 'nao-uuid' },
    ]) {
      expect((await post(sessionBody(trackId, bad))).statusCode, JSON.stringify(bad)).toBe(400);
    }
  });

  it('401 sem cookie', async () => {
    expect((await h.anon('POST', '/study-sessions', sessionBody(trackId))).statusCode).toBe(401);
    expect((await h.anon('GET', '/study-sessions')).statusCode).toBe(401);
    expect((await h.anon('DELETE', `/study-sessions/${randomUUID()}`)).statusCode).toBe(401);
  });
});

describe('GET/DELETE /study-sessions', () => {
  let trackA: string;
  let trackB: string;
  let topicA: string;
  const ids: string[] = [];

  beforeAll(async () => {
    trackA = await fx.mkTrack();
    trackB = await fx.mkTrack();
    topicA = await fx.mkTopic(trackA);
    // A: 3 sessões em dias distintos (4, 3 e 1 dia atrás); B: 1.
    for (const [track, daysAgo, topic] of [
      [trackA, 4, topicA],
      [trackA, 3, undefined],
      [trackA, 1, topicA],
      [trackB, 2, undefined],
    ] as const) {
      const body = sessionBody(track, { startedAt: ago(daysAgo * 24 * HOUR), topicId: topic });
      expect((await post(body)).statusCode).toBe(201);
      if (track === trackA) ids.push(body.id);
    }
  });

  const list = async (params: Record<string, string | number | undefined>) => {
    const res = await h.api('GET', `/study-sessions${qs(params)}`);
    expect(res.statusCode, res.body).toBe(200);
    return studySessionsPageSchema.parse(res.json());
  };

  it('filtra por trilha e ordena por startedAt desc', async () => {
    const p = await list({ trackId: trackA });
    expect(p.total).toBe(3);
    expect(p.items.map((i) => i.id)).toEqual([ids[2], ids[1], ids[0]]);
  });

  it('filtra por tema, por período (study_day inclusivo) e pagina', async () => {
    expect((await list({ trackId: trackA, topicId: topicA })).total).toBe(2);
    const days = (await list({ trackId: trackA })).items.map((i) => i.studyDay).sort();
    const ranged = await list({ trackId: trackA, from: days[1], to: days[2] });
    expect(ranged.total).toBe(2);
    expect((await list({ trackId: trackA, from: days[2] })).total).toBe(1);
    const page2 = await list({ trackId: trackA, pageSize: 2, page: 2 });
    expect(page2).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(page2.items).toHaveLength(1);
    expect((await h.api('GET', '/study-sessions?from=ontem')).statusCode).toBe(400);
  });

  it('DELETE: 204 (hard), depois 404; a listagem deixa de trazer', async () => {
    const id = ids[0]!;
    expect((await h.api('DELETE', `/study-sessions/${id}`)).statusCode).toBe(204);
    expect(await h.prisma.studySession.count({ where: { id } })).toBe(0);
    expect((await h.api('DELETE', `/study-sessions/${id}`)).statusCode).toBe(404);
    expect((await list({ trackId: trackA })).total).toBe(2);
  });
});

describe('dashboard: studyGoal', () => {
  let trackId: string;
  let topicId: string;

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    topicId = await fx.mkTopic(trackId);
  });

  const today = async (): Promise<DashboardToday> => {
    const res = await h.api('GET', '/dashboard/today');
    expect(res.statusCode, res.body).toBe(200);
    return dashboardTodaySchema.parse(res.json());
  };

  it('targetMin vem das settings (0 por padrão) e valida 0..1440', async () => {
    const before = await readSettings(h);
    expect(before.dailyStudyGoalMin).toBeGreaterThanOrEqual(0);
    try {
      expect((await h.api('PATCH', '/settings', { dailyStudyGoalMin: 1441 })).statusCode).toBe(400);
      expect((await h.api('PATCH', '/settings', { dailyStudyGoalMin: -1 })).statusCode).toBe(400);
      const res = await h.api('PATCH', '/settings', { dailyStudyGoalMin: 45 });
      expect(res.statusCode, res.body).toBe(200);
      expect(settingsSchema.parse(res.json()).dailyStudyGoalMin).toBe(45);
      // settings.test.ts apaga/restaura a tabela em paralelo: compara com a leitura imediata.
      const d = await today();
      expect(d.studyGoal.targetMin).toBe((await readSettings(h)).dailyStudyGoalMin);
    } finally {
      await h.api('PATCH', '/settings', { dailyStudyGoalMin: before.dailyStudyGoalMin });
    }
  });

  it('doneMs soma cards + prática + simulados finalizados hoje + sessões, sem contagem dupla', async () => {
    const day = (await today()).day;
    const start = await today();

    // 1) card respondido (já entra em studiedMs).
    const card = await fx.createCard({ topicId });
    const ans = await h.api('POST', `/review/items/${card.items[0]!.id}/answer`, {
      rating: 4,
      responseMs: 3000,
    });
    expect(ans.statusCode, ans.body).toBe(200);
    const afterCard = await today();
    expect(afterCard.studiedMs - start.studiedMs).toBeGreaterThanOrEqual(3000);
    // O mesmo tempo não é somado de novo em outra fonte: doneMs sobe ao menos o que studiedMs subiu.
    expect(afterCard.studyGoal.doneMs - start.studyGoal.doneMs).toBeGreaterThanOrEqual(
      afterCard.studiedMs - start.studiedMs,
    );

    // 2) tentativa de prática com response_ms (e uma de simulado, que NÃO conta).
    const q = questionDetailSchema.parse(
      (
        await h.api('POST', '/questions', {
          type: 'single',
          statementMd: `Enunciado ${fx.sfx} ${randomUUID()}`,
          options: [
            { textMd: 'a', isCorrect: true },
            { textMd: 'b', isCorrect: false },
          ],
          topicId,
        })
      ).json(),
    );
    questionIds.add(q.id);
    const studyDay = new Date(`${day}T00:00:00Z`);
    const attempt = (source: string, responseMs: number | null) =>
      h.prisma.questionAttempt.create({
        data: { id: randomUUID(), userId: h.userId, questionId: q.id, source, questionVersion: 1, isCorrect: true, responseMs, studyDay },
      });
    await attempt('practice', 5000);
    await attempt('exam', 99_000);
    const afterPractice = await today();
    expect(afterPractice.studyGoal.doneMs - afterCard.studyGoal.doneMs).toBeGreaterThanOrEqual(5000);
    expect(afterPractice.studyGoal.doneMs - afterCard.studyGoal.doneMs).toBeLessThan(5000 + 99_000);

    // 3) simulado finalizado agora.
    await h.prisma.exam.create({
      data: {
        id: randomUUID(),
        userId: h.userId,
        trackId,
        mode: 'custom',
        configJson: '{}',
        status: 'finished',
        finishReason: 'submitted',
        startedAt: new Date(Date.now() - 60_000),
        finishedAt: new Date(),
        elapsedMs: 7000,
        questionCount: 1,
        totalWeight: 1,
        scaleMin: 100,
        scaleMax: 1000,
        passScore: 720,
        earnedWeight: 1,
        scorePct: 1,
        scoreScaled: 1000,
        passed: true,
      },
    });
    const afterExam = await today();
    expect(afterExam.studyGoal.doneMs - afterPractice.studyGoal.doneMs).toBeGreaterThanOrEqual(7000);

    // 4) sessão de 1 min terminando agora (study_day = hoje).
    const s = await post(sessionBody(trackId, { startedAt: ago(30_000), durationS: 60, topicId }));
    expect(s.statusCode, s.body).toBe(201);
    const afterSession = await today();
    expect(afterSession.studyGoal.doneMs - afterExam.studyGoal.doneMs).toBeGreaterThanOrEqual(60_000);

    // Total: nada foi perdido nas quatro fontes (outros arquivos só podem somar a mais).
    expect(afterSession.studyGoal.doneMs - start.studyGoal.doneMs).toBeGreaterThanOrEqual(
      3000 + 5000 + 7000 + 60_000,
    );
  });

  it('o contrato existente do dashboard segue intacto', async () => {
    const d = await today();
    expect(d.pending.total).toBe(d.pending.review + d.pending.new);
    expect(d.studyGoal.doneMs).toBeGreaterThanOrEqual(d.studiedMs);
  });
});
