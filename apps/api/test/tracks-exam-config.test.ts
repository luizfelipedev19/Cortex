import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  examResultSchema,
  examSessionSchema,
  questionDetailSchema,
  topicSchema,
  trackSchema,
} from '@cortex/shared';
import type { QuestionDetail, Track } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures } from './helpers/fixtures.js';

// Contrato: docs/adr/0004-mvp3.md (Modelo de dados → tracks; API → Trilhas (3a); Riscos → Cascade)
// e packages/shared/src/schemas/taxonomy.ts. Banco real: só a trilha/temas/questões deste arquivo
// (marcados com fx.sfx) são tocados e apagados no afterAll.
let h: Harness;
const fx = new Fixtures(() => h);
const questionIds = new Set<string>();
const examIds = new Set<string>();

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
  const exams = await prisma.exam.findMany({
    where: { OR: [{ id: { in: [...examIds] } }, { trackId: { in: trackIds } }] },
    select: { id: true },
  });
  if (qIds.length > 0)
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: qIds } } });
  if (exams.length > 0)
    await prisma.exam.deleteMany({ where: { id: { in: exams.map((e) => e.id) } } });
  if (trackIds.length > 0)
    await prisma.studySession.deleteMany({ where: { trackId: { in: trackIds } } });
  if (qIds.length > 0) {
    await prisma.examQuestion.deleteMany({ where: { questionId: { in: qIds } } });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: qIds } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: qIds } } });
    await prisma.question.deleteMany({ where: { id: { in: qIds } } });
  }
  await fx.cleanup();
  await h.close();
});

type Body = Record<string, unknown>;

async function getTrack(id: string): Promise<Track> {
  const res = await h.api('GET', '/tracks');
  expect(res.statusCode).toBe(200);
  const items = (res.json() as { items: unknown[] }).items.map((t) => trackSchema.parse(t));
  const t = items.find((x) => x.id === id);
  expect(t, `trilha ${id}`).toBeDefined();
  return t!;
}

const patch = (id: string, body: Body): Promise<LightMyRequestResponse> =>
  h.api('PATCH', `/tracks/${id}`, body);

async function patchOk(id: string, body: Body): Promise<void> {
  const res = await patch(id, body);
  expect(res.statusCode, res.body).toBe(200);
}

/** Só os campos da prova (sem updatedAt, que muda a cada PATCH). */
const examCfg = (t: Track) => ({
  name: t.name,
  description: t.description,
  examDate: t.examDate,
  targetScore: t.targetScore,
  passScore: t.passScore,
  scoreMin: t.scoreMin,
  scoreMax: t.scoreMax,
  examQuestionCount: t.examQuestionCount,
  examTimeLimitS: t.examTimeLimitS,
});

const DEFAULTS = {
  examDate: null,
  targetScore: null,
  passScore: 720,
  scoreMin: 100,
  scoreMax: 1000,
  examQuestionCount: null,
  examTimeLimitS: null,
};

describe('trilha: campos da prova (defaults, round-trip, parcial)', () => {
  let trackId = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
  });

  it('trilha nova: examDate/targetScore/examQuestionCount/examTimeLimitS null, escala 100/1000/720', async () => {
    const res = await h.api('POST', '/tracks', { name: `track ${fx.sfx} ${randomUUID()}` });
    expect(res.statusCode).toBe(201);
    const created = trackSchema.parse(res.json());
    fx.trackIds.add(created.id);
    expect(created).toMatchObject(DEFAULTS);
    expect(await getTrack(created.id)).toMatchObject(DEFAULTS);
  });

  it('round-trip de todos os campos; resposta do PATCH e GET coerentes', async () => {
    const body = {
      examDate: '2027-05-20',
      targetScore: 850,
      passScore: 700,
      scoreMin: 200,
      scoreMax: 900,
      examQuestionCount: 65,
      examTimeLimitS: 5400,
    };
    const res = await patch(trackId, body);
    expect(res.statusCode, res.body).toBe(200);
    expect(trackSchema.parse(res.json())).toMatchObject(body);
    expect(await getTrack(trackId)).toMatchObject(body);
  });

  it('PATCH parcial preserva o resto (inclusive PATCH só de name)', async () => {
    await patchOk(trackId, {
      examDate: '2027-05-20',
      targetScore: 850,
      passScore: 700,
      scoreMin: 200,
      scoreMax: 900,
      examQuestionCount: 65,
      examTimeLimitS: 5400,
    });
    const before = await getTrack(trackId);
    await patchOk(trackId, { targetScore: 800 });
    expect(examCfg(await getTrack(trackId))).toEqual({ ...examCfg(before), targetScore: 800 });
    const name = `track ${fx.sfx} ${randomUUID()}`;
    await patchOk(trackId, { name });
    expect(examCfg(await getTrack(trackId))).toEqual({
      ...examCfg(before),
      targetScore: 800,
      name,
    });
    await patchOk(trackId, { examTimeLimitS: 60 });
    expect(examCfg(await getTrack(trackId))).toEqual({
      ...examCfg(before),
      targetScore: 800,
      name,
      examTimeLimitS: 60,
    });
  });

  it('null limpa examDate, targetScore, examQuestionCount, examTimeLimitS (escala fica)', async () => {
    await patchOk(trackId, {
      examDate: '2027-01-02',
      targetScore: 800,
      examQuestionCount: 10,
      examTimeLimitS: 600,
    });
    const before = await getTrack(trackId);
    await patchOk(trackId, {
      examDate: null,
      targetScore: null,
      examQuestionCount: null,
      examTimeLimitS: null,
    });
    const after = await getTrack(trackId);
    expect(after).toMatchObject({
      examDate: null,
      targetScore: null,
      examQuestionCount: null,
      examTimeLimitS: null,
    });
    expect([after.scoreMin, after.passScore, after.scoreMax]).toEqual([
      before.scoreMin,
      before.passScore,
      before.scoreMax,
    ]);
  });

  it('limites aceitos: questionCount 1/200, timeLimitS 60/21600, min 0, max 100000, pass = max, target nas bordas', async () => {
    for (const body of [
      { examQuestionCount: 1, examTimeLimitS: 60 },
      { examQuestionCount: 200, examTimeLimitS: 21600 },
      { scoreMin: 0, passScore: 100_000, scoreMax: 100_000, targetScore: 0 },
      { targetScore: 100_000 },
      { scoreMin: 100, passScore: 1000, scoreMax: 1000, targetScore: 1000 },
      { targetScore: 100 },
    ]) {
      await patchOk(trackId, body);
      expect(await getTrack(trackId)).toMatchObject(body);
    }
  });
});

describe('trilha: validação da escala (valor mesclado com o atual)', () => {
  let trackId = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
  });

  beforeEach(async () => {
    await patchOk(trackId, { scoreMin: 100, passScore: 720, scoreMax: 1000, targetScore: null });
  });

  it.each([
    ['min = pass', { scoreMin: 720 }, 'invalid_scale'],
    ['min > pass', { scoreMin: 800 }, 'invalid_scale'],
    ['pass = min', { passScore: 100 }, 'invalid_scale'],
    ['pass < min', { passScore: 50 }, 'invalid_scale'],
    ['pass > max', { passScore: 1001 }, 'invalid_scale'],
    ['max < pass', { scoreMax: 719 }, 'invalid_scale'],
    [
      'tudo junto inconsistente (min 500, pass 400)',
      { scoreMin: 500, passScore: 400 },
      'invalid_scale',
    ],
    ['max > 100000', { scoreMax: 100_001 }, undefined],
    ['min negativo', { scoreMin: -1 }, undefined],
    ['pass não inteiro', { passScore: 720.5 }, undefined],
    ['target < min', { targetScore: 99 }, 'invalid_target_score'],
    ['target > max', { targetScore: 1001 }, 'invalid_target_score'],
    ['examQuestionCount 0', { examQuestionCount: 0 }, undefined],
    ['examQuestionCount 201', { examQuestionCount: 201 }, undefined],
    ['examTimeLimitS 59', { examTimeLimitS: 59 }, undefined],
    ['examTimeLimitS 21601', { examTimeLimitS: 21601 }, undefined],
    ['examDate mês 13', { examDate: '2027-13-01' }, undefined],
    ['examDate datetime', { examDate: '2027-05-20T00:00:00Z' }, undefined],
    ['examDate dd/mm/aaaa', { examDate: '20/05/2027' }, undefined],
  ] as Array<[string, Body, string | undefined]>)(
    '%s → 400 e nada muda',
    async (_n, body, code) => {
      const before = await getTrack(trackId);
      const res = await patch(trackId, { ...body, name: `renomeada ${randomUUID()}` });
      expect(res.statusCode, res.body).toBe(400);
      if (code) expect(res.json()).toMatchObject({ error: code });
      expect(examCfg(await getTrack(trackId))).toEqual(examCfg(before));
    },
  );

  it('baixar max abaixo do target existente → 400 invalid_target_score', async () => {
    await patchOk(trackId, { targetScore: 900 });
    const before = await getTrack(trackId);
    const res = await patch(trackId, { scoreMax: 850 });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_target_score' });
    expect(examCfg(await getTrack(trackId))).toEqual(examCfg(before));
  });

  it('subir min acima do target existente → 400 invalid_target_score', async () => {
    await patchOk(trackId, { targetScore: 300 });
    const res = await patch(trackId, { scoreMin: 400 });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_target_score' });
    expect((await getTrack(trackId)).scoreMin).toBe(100);
  });

  it('baixar max abaixo do pass existente → 400 invalid_scale', async () => {
    const res = await patch(trackId, { scoreMax: 700 });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_scale' });
  });

  it('mudança coordenada válida passa mesmo que cada campo isolado violasse a escala', async () => {
    await patchOk(trackId, { targetScore: 900 });
    await patchOk(trackId, { scoreMin: 0, passScore: 50, scoreMax: 100, targetScore: 60 });
    expect(await getTrack(trackId)).toMatchObject({
      scoreMin: 0,
      passScore: 50,
      scoreMax: 100,
      targetScore: 60,
    });
  });
});

describe('DELETE /tracks/:id com simulados e sessões de estudo', () => {
  it('204; somem exams, exam_questions, study_sessions e topics; questions e question_attempts ficam', async () => {
    const trackId = await fx.mkTrack();
    const tr = await h.api('POST', '/topics', { trackId, name: `topic ${fx.sfx} ${randomUUID()}` });
    expect([200, 201]).toContain(tr.statusCode);
    const topicId = topicSchema.parse(tr.json()).id;
    const qs: QuestionDetail[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await h.api('POST', '/questions', {
        type: 'single',
        statementMd: `Enunciado ${fx.sfx} ${randomUUID()}`,
        options: [
          { textMd: 'a', isCorrect: true },
          { textMd: 'b', isCorrect: false },
        ],
        topicId,
      });
      expect(res.statusCode, res.body).toBe(201);
      const q = questionDetailSchema.parse(res.json());
      questionIds.add(q.id);
      qs.push(q);
    }

    const start = async (): Promise<string> => {
      const examId = randomUUID();
      examIds.add(examId);
      const res = await h.api('POST', '/exams', {
        examId,
        trackId,
        mode: 'custom',
        questionCount: 3,
        timeLimitS: null,
      });
      expect(res.statusCode, res.body).toBe(201);
      return examSessionSchema.parse((res.json() as { exam: unknown }).exam).id;
    };

    // e1 finalizado com uma resposta (gera tentativa source='exam'); e2 em andamento com resposta.
    const e1 = await start();
    const items1 = await h.prisma.examQuestion.findMany({ where: { examId: e1 } });
    const first = items1.find((i) => i.position === 0)!;
    const q1 = qs.find((q) => q.id === first.questionId)!;
    const put1 = await h.api('PUT', `/exams/${e1}/questions/0`, {
      selectedOptionIds: [q1.options.find((o) => o.isCorrect)!.id],
      flagged: false,
    });
    expect(put1.statusCode, put1.body).toBe(200);
    const fin = await h.api('POST', `/exams/${e1}/finish`);
    expect(fin.statusCode, fin.body).toBe(200);
    examResultSchema.parse(fin.json());
    expect(await h.prisma.questionAttempt.count({ where: { id: first.id, source: 'exam' } })).toBe(
      1,
    );

    const e2 = await start();
    const put2 = await h.api('PUT', `/exams/${e2}/questions/1`, {
      selectedOptionIds: [],
      flagged: true,
    });
    expect(put2.statusCode, put2.body).toBe(200);

    const sessionId = randomUUID();
    const startedAt = new Date(Date.now() - 3600_000);
    await h.prisma.studySession.create({
      data: {
        id: sessionId,
        userId: h.userId,
        trackId,
        topicId,
        startedAt,
        durationS: 600,
        studyDay: new Date(`${startedAt.toISOString().slice(0, 10)}T00:00:00.000Z`),
        note: `nota ${fx.sfx}`,
      },
    });

    const del = await h.api('DELETE', `/tracks/${trackId}`);
    expect(del.statusCode, del.body).toBe(204);

    expect(await h.prisma.track.count({ where: { id: trackId } })).toBe(0);
    expect(await h.prisma.exam.count({ where: { id: { in: [e1, e2] } } })).toBe(0);
    expect(await h.prisma.examQuestion.count({ where: { examId: { in: [e1, e2] } } })).toBe(0);
    expect(await h.prisma.studySession.count({ where: { id: sessionId } })).toBe(0);
    expect(await h.prisma.topic.count({ where: { trackId } })).toBe(0);
    const left = await h.prisma.question.findMany({ where: { id: { in: qs.map((q) => q.id) } } });
    expect(left).toHaveLength(3);
    for (const q of left) {
      expect(q.deletedAt).toBeNull();
      expect(q.topicId).toBeNull();
    }
    const att = await h.prisma.questionAttempt.findUnique({ where: { id: first.id } });
    expect(att).not.toBeNull();
    expect(att!.source).toBe('exam');
    expect((await h.api('GET', `/exams/${e1}`)).statusCode).toBe(404);
  });
});
