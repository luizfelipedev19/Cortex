import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  domainSchema,
  examAnswerSavedSchema,
  examPlanSchema,
  examQuestionViewSchema,
  examResultSchema,
  examSessionSchema,
  examsPageSchema,
  localDayKey,
  questionDetailSchema,
  topicSchema,
} from '@cortex/shared';
import type {
  ExamAnswerSaved,
  ExamPlan,
  ExamQuestionView,
  ExamResult,
  ExamSession,
  QuestionDetail,
} from '@cortex/shared';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, dayKeyOf, qs, readSettings } from './helpers/fixtures.js';

// Contrato: docs/adr/0004-mvp3.md (Regras de domínio, Congelamento, Tentativas, Imutabilidade, Nota,
// Máquina de estados, API → Simulados, Riscos) e packages/shared/src/schemas/exam.ts.
// Banco real do usuário: cada describe cria a PRÓPRIA trilha (domínios, temas e questões marcados com
// fx.sfx). O afterAll apaga só o que foi criado aqui, na ordem das FKs. O tempo é controlado recuando
// `resumed_at`/`elapsed_ms` do exame via prisma (o servidor é a fonte da verdade), sem sleeps longos.
let h: Harness;
const fx = new Fixtures(() => h);
const questionIds = new Set<string>();
const examIds = new Set<string>();
/** Exames que podem ter ficado ativos: o afterEach abandona (uma trilha só aceita um ativo). */
const openExams = new Set<string>();

beforeAll(async () => {
  h = await setupHarness();
});

afterEach(async () => {
  if (!h) return;
  for (const id of openExams) await h.api('DELETE', `/exams/${id}`);
  openExams.clear();
});

afterAll(async () => {
  if (!h) return;
  const { prisma } = h;
  const trackIds = [...fx.trackIds];
  const exams = await prisma.exam.findMany({
    where: { OR: [{ id: { in: [...examIds] } }, { trackId: { in: trackIds } }] },
    select: { id: true },
  });
  const eIds = exams.map((e) => e.id);
  const strayQ = await prisma.question.findMany({
    where: { statementMd: { contains: fx.sfx } },
    select: { id: true },
  });
  for (const s of strayQ) questionIds.add(s.id);
  const qIds = [...questionIds];
  for (let i = 0; i < eIds.length; i += 200) {
    const chunk = eIds.slice(i, i + 200);
    const items = await prisma.examQuestion.findMany({
      where: { examId: { in: chunk } },
      select: { id: true },
    });
    const itemIds = items.map((x) => x.id);
    for (let j = 0; j < itemIds.length; j += 500) {
      await prisma.questionAttempt.deleteMany({ where: { id: { in: itemIds.slice(j, j + 500) } } });
    }
    // exam_questions saem em cascade com o exame.
    await prisma.exam.deleteMany({ where: { id: { in: chunk } } });
  }
  if (trackIds.length > 0) {
    await prisma.studySession.deleteMany({ where: { trackId: { in: trackIds } } });
  }
  for (let i = 0; i < qIds.length; i += 500) {
    const ids = qIds.slice(i, i + 500);
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.examQuestion.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  await fx.cleanup();
  await h.close();
});

// ---------- helpers ----------

type Body = Record<string, unknown>;

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const marker = (): string => `${fx.sfx} ${randomUUID()}`;
const sorted = (a: readonly string[]): string[] => [...a].sort();

const opts = (n: number, correct: number[]): Array<{ textMd: string; isCorrect: boolean }> =>
  Array.from({ length: n }, (_, i) => ({
    textMd: `opção ${i + 1}`,
    isCorrect: correct.includes(i),
  }));

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', payload);
  if (res.statusCode === 201) {
    const id = (res.json() as { id?: unknown }).id;
    if (typeof id === 'string') questionIds.add(id);
  }
  expect(res.statusCode, res.body).toBe(201);
  return questionDetailSchema.parse(res.json());
}
const qSingle = (topicId: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'single',
    statementMd: `Enunciado ${marker()}`,
    options: opts(4, [1]),
    topicId,
    ...extra,
  });
const qMultiple = (topicId: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'multiple',
    statementMd: `Enunciado ${marker()}`,
    options: opts(5, [0, 2]),
    topicId,
    ...extra,
  });
const qTrueFalse = (topicId: string, ans: boolean, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'true_false',
    statementMd: `Enunciado ${marker()}`,
    correctAnswer: ans,
    topicId,
    ...extra,
  });
const qEssay = (topicId: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'essay',
    statementMd: `Enunciado ${marker()}`,
    answerMd: `modelo ${randomUUID()}`,
    topicId,
    ...extra,
  });

async function times<T>(n: number, fn: (i: number) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(await fn(i));
  return out;
}

const correctOf = (q: QuestionDetail): string[] =>
  q.options.filter((o) => o.isCorrect).map((o) => o.id);
const wrongOf = (q: QuestionDetail): string[] =>
  q.options.filter((o) => !o.isCorrect).map((o) => o.id);

async function mkDomain(trackId: string, name: string, weightPercent: number): Promise<string> {
  const res = await h.api('POST', `/tracks/${trackId}/domains`, { name, weightPercent });
  expect([200, 201], res.body).toContain(res.statusCode);
  return domainSchema.parse(res.json()).id;
}

async function mkTopic(
  trackId: string,
  o: { parentId?: string; domainId?: string } = {},
): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, name: `topic ${marker()}`, ...o });
  expect([200, 201], res.body).toContain(res.statusCode);
  return topicSchema.parse(res.json()).id;
}

async function patchTrackOk(trackId: string, body: Body): Promise<void> {
  const res = await h.api('PATCH', `/tracks/${trackId}`, body);
  expect(res.statusCode, res.body).toBe(200);
}

/** Código do erro: AppError → {error: code}; refinement Zod → código na mensagem. */
function expectError(res: LightMyRequestResponse, status: number, code?: string): void {
  expect(res.statusCode, res.body).toBe(status);
  if (code) expect(res.body).toContain(code);
}

interface ExamInput {
  trackId: string;
  questionCount: number;
  mode?: 'custom' | 'blueprint';
  topicIds?: string[];
  difficulties?: string[];
  timeLimitS?: number | null;
  examId?: string;
  dryRun?: boolean;
}

const examBody = (i: ExamInput): Body => ({
  examId: randomUUID(),
  mode: 'custom',
  timeLimitS: null,
  ...i,
});

function postExam(body: Body): Promise<LightMyRequestResponse> {
  const id = body.examId;
  if (typeof id === 'string') {
    examIds.add(id);
    if (body.dryRun !== true) openExams.add(id);
  }
  return h.api('POST', '/exams', body);
}

async function dryRun(i: ExamInput): Promise<ExamPlan> {
  const body = examBody({ ...i, dryRun: true });
  const res = await postExam(body);
  expect(res.statusCode, res.body).toBe(200);
  expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
  return examPlanSchema.parse(res.json());
}

interface Started {
  id: string;
  exam: ExamSession;
  plan: ExamPlan;
}

async function startExam(i: ExamInput): Promise<Started> {
  const body = examBody(i);
  const res = await postExam(body);
  expect(res.statusCode, res.body).toBe(201);
  const b = res.json() as { exam: unknown; plan: unknown };
  const exam = examSessionSchema.parse(b.exam);
  expect(exam.id).toBe(body.examId);
  return { id: exam.id, exam, plan: examPlanSchema.parse(b.plan) };
}

async function getSession(id: string): Promise<ExamSession> {
  const res = await h.api('GET', `/exams/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return examSessionSchema.parse(res.json());
}

async function getView(id: string, pos: number): Promise<ExamQuestionView> {
  const res = await h.api('GET', `/exams/${id}/questions/${pos}`);
  expect(res.statusCode, res.body).toBe(200);
  return examQuestionViewSchema.parse(res.json());
}

const putAnswer = (
  id: string,
  pos: number,
  selectedOptionIds: string[],
  flagged = false,
): Promise<LightMyRequestResponse> =>
  h.api('PUT', `/exams/${id}/questions/${pos}`, { selectedOptionIds, flagged });

async function save(
  id: string,
  pos: number,
  sel: string[],
  flagged = false,
): Promise<ExamAnswerSaved> {
  const res = await putAnswer(id, pos, sel, flagged);
  expect(res.statusCode, res.body).toBe(200);
  return examAnswerSavedSchema.parse(res.json());
}

async function finish(id: string): Promise<ExamResult> {
  const res = await h.api('POST', `/exams/${id}/finish`);
  expect(res.statusCode, res.body).toBe(200);
  return examResultSchema.parse(res.json());
}

async function getResult(id: string): Promise<ExamResult> {
  const res = await h.api('GET', `/exams/${id}/result`);
  expect(res.statusCode, res.body).toBe(200);
  return examResultSchema.parse(res.json());
}

async function abandon(id: string): Promise<void> {
  const res = await h.api('DELETE', `/exams/${id}`);
  expect(res.statusCode, res.body).toBe(204);
}

const itemsOf = (examId: string) =>
  h.prisma.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' } });
const examRow = (id: string) => h.prisma.exam.findUniqueOrThrow({ where: { id } });
const parseIds = (s: string | null): string[] => (s ? (JSON.parse(s) as string[]) : []);

/** questionId → position, pelo snapshot gravado. */
async function posOf(examId: string): Promise<Map<string, number>> {
  const items = await itemsOf(examId);
  return new Map(items.map((i) => [i.questionId, i.position]));
}

/** Recua o relógio: o trecho corrente começou `agoMs` atrás, com `elapsedMs` acumulado antes. */
async function shiftClock(examId: string, elapsedMs: number, agoMs: number): Promise<Date> {
  const resumedAt = new Date(Date.now() - agoMs);
  await h.prisma.exam.update({ where: { id: examId }, data: { elapsedMs, resumedAt } });
  return resumedAt;
}

async function attemptsOf(itemIds: string[]) {
  return h.prisma.questionAttempt.findMany({ where: { id: { in: itemIds } } });
}

const planDom = (p: ExamPlan, domainId: string) => {
  const d = p.perDomain.find((x) => x.domainId === domainId);
  expect(d, `perDomain ${domainId}: ${JSON.stringify(p)}`).toBeDefined();
  return d!;
};
const codes = (p: ExamPlan): string[] => p.warnings.map((w) => w.code);

const LEAK_KEYS = [
  'isCorrect',
  'is_correct',
  'correctOptionIds',
  'correct_option_ids',
  'explanationMd',
  'explanation_md',
  'explanation',
  'answerMd',
  'answer_md',
];
const LEAK_STRINGS = [
  'isCorrect',
  'is_correct',
  'correctOption',
  'correct_option',
  'explanation',
  'answerMd',
  'answer_md',
];

/** Varre o JSON inteiro (chaves em qualquer nível) e a string do corpo atrás do gabarito. */
function expectNoLeak(res: LightMyRequestResponse, secrets: string[] = []): void {
  const walk = (v: unknown, path: string): void => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`));
      return;
    }
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        expect(LEAK_KEYS, `chave ${path}.${k}`).not.toContain(k);
        if (k === 'correction') expect(x, `${path}.correction`).toBeNull();
        walk(x, `${path}.${k}`);
      }
    }
  };
  walk(res.json(), '$');
  for (const s of [...LEAK_STRINGS, ...secrets]) expect(res.body, s).not.toContain(s);
}

// ---------- 401 ----------

describe('401 sem cookie (exams)', () => {
  const id = randomUUID();
  it.each([
    [
      'POST',
      '/exams',
      { examId: id, trackId: randomUUID(), mode: 'custom', questionCount: 1, timeLimitS: null },
    ],
    ['GET', '/exams', undefined],
    ['GET', `/exams/${id}`, undefined],
    ['GET', `/exams/${id}/questions/0`, undefined],
    ['PUT', `/exams/${id}/questions/0`, { selectedOptionIds: [], flagged: false }],
    ['POST', `/exams/${id}/pause`, undefined],
    ['POST', `/exams/${id}/resume`, undefined],
    ['POST', `/exams/${id}/finish`, undefined],
    ['DELETE', `/exams/${id}`, undefined],
    ['GET', `/exams/${id}/result`, undefined],
    ['POST', `/exams/${id}/cards`, {}],
  ] as const)('%s %s', async (method, url, payload) => {
    const res = await h.anon(method, url, payload);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('sem cookie nada muda num exame real (criação, resposta, pausa, finalização, abandono)', async () => {
    const trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    const q = await qSingle(t);
    const anonId = randomUUID();
    const r0 = await h.anon(
      'POST',
      '/exams',
      examBody({ examId: anonId, trackId, questionCount: 1 }),
    );
    expect(r0.statusCode).toBe(401);
    expect(await h.prisma.exam.count({ where: { id: anonId } })).toBe(0);

    const { id: eid } = await startExam({ trackId, questionCount: 1 });
    const put = await h.anon('PUT', `/exams/${eid}/questions/0`, {
      selectedOptionIds: correctOf(q),
      flagged: true,
    });
    expect(put.statusCode).toBe(401);
    for (const [m, u] of [
      ['POST', `/exams/${eid}/pause`],
      ['POST', `/exams/${eid}/finish`],
      ['DELETE', `/exams/${eid}`],
    ] as const) {
      expect((await h.anon(m, u)).statusCode).toBe(401);
    }
    const get = await h.anon('GET', `/exams/${eid}/questions/0`);
    expect(get.statusCode).toBe(401);
    expect(get.body).not.toContain(q.statementMd);
    const row = await examRow(eid);
    expect(row.status).toBe('in_progress');
    const [item] = await itemsOf(eid);
    expect(item!.selectedOptionIds).toBeNull();
    expect(item!.flagged).toBe(false);
  });
});

// ---------- Plano / dryRun ----------

describe('POST /exams dryRun: blueprint 60/40 com questões suficientes', () => {
  let trackId = '';
  let dA = '';
  let dB = '';
  let tA = '';
  let tB = '';
  let other = '';
  let tOther = '';
  const essays: string[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    dA = await mkDomain(trackId, 'A', 60);
    dB = await mkDomain(trackId, 'B', 40);
    tA = await mkTopic(trackId, { domainId: dA });
    tB = await mkTopic(trackId, { domainId: dB });
    await times(8, () => qSingle(tA));
    await times(8, () => qSingle(tB));
    // Essay NUNCA entra (nem no pool, nem no available).
    for (const e of await times(2, () => qEssay(tA))) essays.push(e.id);
    other = await fx.mkTrack();
    tOther = await mkTopic(other);
    await qSingle(tOther);
  });

  it('blueprint N=10 → A 6 / B 4, sem avisos, nada gravado', async () => {
    const before = await h.prisma.exam.count({ where: { trackId } });
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 10 });
    expect(p.requested).toBe(10);
    expect(p.total).toBe(10);
    expect(p.available).toBe(16); // 8 + 8; as 2 essays ficam fora
    expect(planDom(p, dA)).toMatchObject({
      weightPercent: 60,
      requested: 6,
      allocated: 6,
      available: 8,
    });
    expect(planDom(p, dB)).toMatchObject({
      weightPercent: 40,
      requested: 4,
      allocated: 4,
      available: 8,
    });
    expect(p.warnings).toEqual([]);
    expect(await h.prisma.exam.count({ where: { trackId } })).toBe(before);
  });

  it('custom dryRun: available = pool sem essay; topicIds restringe; nada gravado', async () => {
    const before = await h.prisma.exam.count({ where: { trackId } });
    const all = await dryRun({ trackId, questionCount: 10 });
    expect(all.available).toBe(16);
    expect(all.requested).toBe(10);
    expect(all.total).toBe(10);
    expect(codes(all)).not.toContain('total_shortfall');
    const onlyA = await dryRun({ trackId, questionCount: 5, topicIds: [tA] });
    expect(onlyA.available).toBe(8);
    expect(onlyA.total).toBe(5);
    expect(await h.prisma.exam.count({ where: { trackId } })).toBe(before);
  });

  it('questionCount > pool → plano com total_shortfall (custom e blueprint), não erro', async () => {
    const c = await dryRun({ trackId, questionCount: 50 });
    expect(c.requested).toBe(50);
    expect(c.total).toBe(16);
    expect(codes(c)).toContain('total_shortfall');
    const b = await dryRun({ trackId, mode: 'blueprint', questionCount: 50 });
    expect(b.requested).toBe(50);
    expect(b.total).toBe(16);
    expect(codes(b)).toContain('total_shortfall');
    // 50·60% = 30 e 50·40% = 20 pedidos; só há 8 em cada.
    expect(planDom(b, dA)).toMatchObject({ requested: 30, allocated: 8, available: 8 });
    expect(planDom(b, dB)).toMatchObject({ requested: 20, allocated: 8, available: 8 });
  });

  it('blueprint criado: 6 itens com domínio A e 4 com B (snapshot domain_id/domain_name)', async () => {
    const { id, exam, plan } = await startExam({ trackId, mode: 'blueprint', questionCount: 10 });
    expect(exam.questionCount).toBe(10);
    expect(plan.total).toBe(10);
    const items = await itemsOf(id);
    expect(items).toHaveLength(10);
    expect(items.filter((i) => i.domainId === dA)).toHaveLength(6);
    expect(items.filter((i) => i.domainId === dB)).toHaveLength(4);
    for (const i of items) expect(i.domainName).toBe(i.domainId === dA ? 'A' : 'B');
    const row = await examRow(id);
    expect(row.mode).toBe('blueprint');
  });

  it('custom N=18 (> 16 não-essay): cria com 16 e nenhum essay', async () => {
    const { id, exam, plan } = await startExam({ trackId, questionCount: 18 });
    expect(plan.total).toBe(16);
    expect(codes(plan)).toContain('total_shortfall');
    expect(exam.questionCount).toBe(16);
    const items = await itemsOf(id);
    expect(items).toHaveLength(16);
    const qids = items.map((i) => i.questionId);
    for (const e of essays) expect(qids).not.toContain(e);
    const types = await h.prisma.question.findMany({
      where: { id: { in: qids } },
      select: { type: true },
    });
    expect(types.every((t) => t.type !== 'essay')).toBe(true);
    expect(new Set(qids).size).toBe(16);
  });

  it('blueprint com topicIds → 400 topics_not_allowed (nada gravado)', async () => {
    for (const dry of [true, false]) {
      const body = examBody({
        trackId,
        mode: 'blueprint',
        questionCount: 5,
        topicIds: [tA],
        dryRun: dry,
      });
      expectError(await postExam(body), 400, 'topics_not_allowed');
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
  });

  it('topicId de outra trilha ou inexistente → 400 invalid_topic', async () => {
    for (const topicIds of [[tOther], [tA, tOther], [randomUUID()]]) {
      const body = examBody({ trackId, questionCount: 3, topicIds });
      expectError(await postExam(body), 400, 'invalid_topic');
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
  });

  it('trilha inexistente → 404 (dryRun e criação)', async () => {
    for (const dry of [true, false]) {
      const body = examBody({ trackId: randomUUID(), questionCount: 3, dryRun: dry });
      const res = await postExam(body);
      expect(res.statusCode, res.body).toBe(404);
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
  });

  it('difficulties filtra o pool: só medium → 16; só hard → 400 no_questions', async () => {
    expect((await dryRun({ trackId, questionCount: 5, difficulties: ['medium'] })).available).toBe(
      16,
    );
    expectError(
      await postExam(examBody({ trackId, questionCount: 5, difficulties: ['hard'], dryRun: true })),
      400,
      'no_questions',
    );
  });

  it.each([
    ['questionCount 0', { questionCount: 0 }],
    ['questionCount 201', { questionCount: 201 }],
    ['questionCount 1.5', { questionCount: 1.5 }],
    ['timeLimitS 59', { timeLimitS: 59 }],
    ['timeLimitS 21601', { timeLimitS: 21601 }],
    ['mode inválido', { mode: 'random' }],
    ['difficulties vazio', { difficulties: [] }],
    ['difficulty inválida', { difficulties: ['insane'] }],
    ['topicIds com 51', { topicIds: Array.from({ length: 51 }, () => randomUUID()) }],
    ['trackId malformado', { trackId: 'abc' }],
  ] as Array<[string, Body]>)('%s → 400 e nada gravado', async (_n, override) => {
    for (const dry of [true, false]) {
      const body = { ...examBody({ trackId, questionCount: 5, dryRun: dry }), ...override };
      const res = await postExam(body);
      expect(res.statusCode, res.body).toBe(400);
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
  });

  it('examId malformado → 400', async () => {
    const res = await h.api('POST', '/exams', {
      ...examBody({ trackId, questionCount: 5 }),
      examId: 'abc',
    });
    expect(res.statusCode, res.body).toBe(400);
  });

  it('limites aceitos: questionCount 1 e 200, timeLimitS 60 e 21600 (dryRun)', async () => {
    expect((await dryRun({ trackId, questionCount: 1 })).total).toBe(1);
    const big = await dryRun({ trackId, questionCount: 200 });
    expect(big.total).toBe(16);
    expect((await dryRun({ trackId, questionCount: 3, timeLimitS: 60 })).total).toBe(3);
    expect((await dryRun({ trackId, questionCount: 3, timeLimitS: 21600 })).total).toBe(3);
  });
});

describe('blueprint: déficit num domínio é redistribuído', () => {
  let trackId = '';
  let dA = '';
  let dB = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    dA = await mkDomain(trackId, 'A', 60);
    dB = await mkDomain(trackId, 'B', 40);
    const tA = await mkTopic(trackId, { domainId: dA });
    const tB = await mkTopic(trackId, { domainId: dB });
    await times(2, () => qSingle(tA));
    await times(10, () => qSingle(tB));
  });

  it('N=10: A pede 6 e só tem 2 → domain_shortfall; o restante vai para B (8)', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 10 });
    expect(p.total).toBe(10);
    expect(planDom(p, dA)).toMatchObject({ requested: 6, allocated: 2, available: 2 });
    expect(planDom(p, dB)).toMatchObject({ requested: 4, allocated: 8, available: 10 });
    expect(p.warnings).toContainEqual(
      expect.objectContaining({
        code: 'domain_shortfall',
        domainId: dA,
        requested: 6,
        available: 2,
      }),
    );
    expect(p.warnings.filter((w) => w.code === 'domain_shortfall' && w.domainId === dB)).toEqual(
      [],
    );
    expect(codes(p)).not.toContain('total_shortfall');
  });

  it('N=15 > 12 disponíveis → total 12 com total_shortfall', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 15 });
    expect(p.requested).toBe(15);
    expect(p.total).toBe(12);
    expect(codes(p)).toContain('total_shortfall');
    expect(planDom(p, dA)).toMatchObject({ requested: 9, allocated: 2 });
    expect(planDom(p, dB)).toMatchObject({ requested: 6, allocated: 10 });
  });

  it('criado com N=10: 2 itens de A e 8 de B', async () => {
    const { id } = await startExam({ trackId, mode: 'blueprint', questionCount: 10 });
    const items = await itemsOf(id);
    expect(items.filter((i) => i.domainId === dA)).toHaveLength(2);
    expect(items.filter((i) => i.domainId === dB)).toHaveLength(8);
  });
});

describe('blueprint: pesos que não somam 100 e domínio de peso 0', () => {
  let trackId = '';
  let dA = '';
  let dB = '';
  let dZ = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    dA = await mkDomain(trackId, 'A', 30);
    dB = await mkDomain(trackId, 'B', 30);
    dZ = await mkDomain(trackId, 'Z', 0);
    const tA = await mkTopic(trackId, { domainId: dA });
    const tB = await mkTopic(trackId, { domainId: dB });
    const tZ = await mkTopic(trackId, { domainId: dZ });
    await times(5, () => qSingle(tA));
    await times(5, () => qSingle(tB));
    await times(3, () => qSingle(tZ));
  });

  it('30/30/0 → normaliza para 50/50 com weights_not_100; Z fica de fora', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 4 });
    expect(codes(p)).toContain('weights_not_100');
    expect(p.total).toBe(4);
    expect(planDom(p, dA).allocated).toBe(2);
    expect(planDom(p, dB).allocated).toBe(2);
    const z = p.perDomain.find((d) => d.domainId === dZ);
    if (z) expect(z.allocated).toBe(0);
  });

  it('N=13: o domínio de peso 0 não completa o déficit (total 10, total_shortfall)', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 13 });
    expect(p.total).toBe(10);
    expect(codes(p)).toContain('total_shortfall');
    const { id } = await startExam({ trackId, mode: 'blueprint', questionCount: 13 });
    const items = await itemsOf(id);
    expect(items).toHaveLength(10);
    expect(items.filter((i) => i.domainId === dZ)).toEqual([]);
  });

  it('N=5 com 50/50: empate de resto e de peso vai para o domínio de menor position', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 5 });
    const doms = await h.prisma.domain.findMany({ where: { id: { in: [dA, dB] } } });
    const pa = doms.find((d) => d.id === dA)!.position;
    const pb = doms.find((d) => d.id === dB)!.position;
    const a = planDom(p, dA).allocated;
    const b = planDom(p, dB).allocated;
    expect(a + b).toBe(5);
    if (pa < pb) expect([a, b]).toEqual([3, 2]);
    else if (pb < pa) expect([a, b]).toEqual([2, 3]);
    else expect(sorted([String(a), String(b)])).toEqual(['2', '3']);
  });
});

describe('blueprint: domínio efetivo (herança) e excluded_without_domain', () => {
  let trackId = '';
  let dA = '';
  const inherited: string[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    dA = await mkDomain(trackId, 'A', 100);
    const P = await mkTopic(trackId, { domainId: dA });
    const C = await mkTopic(trackId, { parentId: P }); // sem domínio → herda A
    const G = await mkTopic(trackId, { parentId: C }); // neto sem domínio → herda A do avô
    const X = await mkTopic(trackId); // raiz sem domínio
    const Y = await mkTopic(trackId, { parentId: X }); // filho de raiz sem domínio
    await times(2, () => qSingle(P));
    for (const q of await times(3, () => qSingle(C))) inherited.push(q.id);
    for (const q of await times(1, () => qSingle(G))) inherited.push(q.id);
    await times(2, () => qSingle(X));
    await times(2, () => qSingle(Y));
  });

  it('blueprint N=9: só as 6 com domínio efetivo; 4 excluídas com aviso e contagem', async () => {
    const p = await dryRun({ trackId, mode: 'blueprint', questionCount: 9 });
    expect(p.total).toBe(6);
    expect(planDom(p, dA)).toMatchObject({ allocated: 6, available: 6 });
    expect(p.warnings).toContainEqual(
      expect.objectContaining({ code: 'excluded_without_domain', count: 4 }),
    );
    expect(codes(p)).toContain('total_shortfall');
  });

  it('custom N=10: entram todas as 10, sem excluded_without_domain', async () => {
    const p = await dryRun({ trackId, questionCount: 10 });
    expect(p.total).toBe(10);
    expect(p.available).toBe(10);
    expect(codes(p)).not.toContain('excluded_without_domain');
  });

  it('criado com N=6: todos os itens com domínio A, inclusive subtema e neto herdados', async () => {
    const { id } = await startExam({ trackId, mode: 'blueprint', questionCount: 6 });
    const items = await itemsOf(id);
    expect(items).toHaveLength(6);
    for (const i of items) {
      expect(i.domainId).toBe(dA);
      expect(i.domainName).toBe('A');
    }
    const qids = items.map((i) => i.questionId);
    for (const q of inherited) expect(qids).toContain(q);
  });
});

describe('blueprint sem pesos e pool vazio', () => {
  let trackId = '';
  let tE = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const d0 = await mkDomain(trackId, 'Zero', 0);
    const tA = await mkTopic(trackId, { domainId: d0 });
    tE = await mkTopic(trackId);
    await times(3, () => qSingle(tA));
    await qEssay(tE);
  });

  it('soma dos pesos 0 → 400 no_domain_weights; custom na mesma trilha funciona', async () => {
    for (const dry of [true, false]) {
      const body = examBody({ trackId, mode: 'blueprint', questionCount: 3, dryRun: dry });
      expectError(await postExam(body), 400, 'no_domain_weights');
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
    expect((await dryRun({ trackId, questionCount: 3 })).total).toBe(3);
  });

  it('pool vazio (só essay no tema; trilha sem questões) → 400 no_questions', async () => {
    for (const dry of [true, false]) {
      const body = examBody({ trackId, questionCount: 3, topicIds: [tE], dryRun: dry });
      expectError(await postExam(body), 400, 'no_questions');
      expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    }
    const empty = await fx.mkTrack();
    await mkTopic(empty);
    expectError(
      await postExam(examBody({ trackId: empty, questionCount: 3 })),
      400,
      'no_questions',
    );
  });
});

// ---------- Criação ----------

describe('POST /exams: criação, idempotência e um ativo por trilha', () => {
  let trackId = '';
  let topic = '';
  let pool: QuestionDetail[] = [];
  let track2 = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    topic = await mkTopic(trackId);
    pool = [];
    for (const w of [1, 2, 3, 1, 2, 3]) pool.push(await qSingle(topic, { weight: w }));
    track2 = await fx.mkTrack();
    await qSingle(await mkTopic(track2));
  });

  it('201 {exam, plan}: in_progress, relógio, itens e snapshot no banco', async () => {
    const t0 = Date.now();
    const { id, exam, plan } = await startExam({ trackId, questionCount: 6, timeLimitS: 600 });
    expect(exam.trackId).toBe(trackId);
    expect(exam.mode).toBe('custom');
    expect(exam.status).toBe('in_progress');
    expect(exam.finishReason).toBeNull();
    expect(exam.timeLimitS).toBe(600);
    expect(exam.questionCount).toBe(6);
    expectIso(exam.startedAt);
    expectIso(exam.clock.serverNow);
    expect(exam.clock.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(exam.clock.elapsedMs).toBeLessThan(10_000);
    expect(exam.clock.remainingMs).toBe(600_000 - exam.clock.elapsedMs);
    expect(exam.items.map((i) => i.position)).toEqual([0, 1, 2, 3, 4, 5]);
    for (const i of exam.items) {
      expect(i).toEqual({
        position: i.position,
        answered: false,
        flagged: false,
        changed: false,
        deleted: false,
      });
    }
    expect(plan.total).toBe(6);

    const row = await examRow(id);
    expect(row.status).toBe('in_progress');
    expect(row.trackId).toBe(trackId);
    expect(row.elapsedMs).toBe(0);
    expect(row.resumedAt?.getTime()).toBe(row.startedAt.getTime());
    expect(row.startedAt.getTime()).toBeGreaterThanOrEqual(t0 - 2000);
    expect(row.finishedAt).toBeNull();
    expect(row.questionCount).toBe(6);
    expect(row.totalWeight).toBe(12);
    expect([row.scaleMin, row.scaleMax, row.passScore]).toEqual([100, 1000, 720]);
    expect([row.earnedWeight, row.scoreScaled, row.scorePct, row.passed]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(JSON.parse(row.configJson)).toMatchObject({
      v: 1,
      mode: 'custom',
      questionCount: 6,
      timeLimitS: 600,
    });

    const items = await itemsOf(id);
    expect(items.map((i) => i.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sorted(items.map((i) => i.questionId))).toEqual(sorted(pool.map((q) => q.id)));
    for (const i of items) {
      const q = pool.find((x) => x.id === i.questionId)!;
      expect(i.weight).toBe(q.weight);
      expect(i.questionVersion).toBe(q.version);
      expect(sorted(parseIds(i.optionIds))).toEqual(sorted(q.options.map((o) => o.id)));
      expect(sorted(parseIds(i.correctOptionIds))).toEqual(sorted(correctOf(q)));
      expect(i.selectedOptionIds).toBeNull();
      expect(i.answeredAt).toBeNull();
      expect(i.flagged).toBe(false);
      expect(i.isCorrect).toBeNull();
      expect(i.cardId).toBeNull();
    }
  });

  it('mesmo examId → 200 com o mesmo exame; uma linha só e itens não duplicados', async () => {
    const body = examBody({ trackId, questionCount: 6 });
    const r1 = await postExam(body);
    expect(r1.statusCode, r1.body).toBe(201);
    const r2 = await postExam(body);
    expect(r2.statusCode, r2.body).toBe(200);
    const b2 = r2.json() as Body;
    const ex2 = (('exam' in b2 ? b2.exam : b2) as { id: string }).id;
    expect(ex2).toBe(body.examId);
    expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(1);
    expect(await h.prisma.examQuestion.count({ where: { examId: body.examId as string } })).toBe(6);
  });

  it('segundo simulado ativo na mesma trilha → 409 exam_in_progress (também se pausado)', async () => {
    const { id } = await startExam({ trackId, questionCount: 2 });
    const body = examBody({ trackId, questionCount: 2 });
    expectError(await postExam(body), 409, 'exam_in_progress');
    expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(0);
    expect((await h.api('POST', `/exams/${id}/pause`)).statusCode).toBe(200);
    const body2 = examBody({ trackId, questionCount: 2 });
    expectError(await postExam(body2), 409, 'exam_in_progress');
    expect(await h.prisma.exam.count({ where: { id: body2.examId as string } })).toBe(0);
  });

  it('examId já usado em outra trilha → 409 exam_conflict; a outra trilha fica sem exame', async () => {
    const { id } = await startExam({ trackId, questionCount: 2 });
    const before = await h.prisma.exam.count({ where: { trackId: track2 } });
    const res = await postExam(examBody({ examId: id, trackId: track2, questionCount: 1 }));
    expectError(res, 409, 'exam_conflict');
    expect(await h.prisma.exam.count({ where: { trackId: track2 } })).toBe(before);
    expect((await examRow(id)).trackId).toBe(trackId);
  });

  it('outra trilha pode ter um ativo ao mesmo tempo', async () => {
    const a = await startExam({ trackId, questionCount: 2 });
    const b = await startExam({ trackId: track2, questionCount: 1 });
    expect((await getSession(a.id)).status).toBe('in_progress');
    expect((await getSession(b.id)).status).toBe('in_progress');
  });

  it('depois de abandonar ou finalizar pode criar outro', async () => {
    const a = await startExam({ trackId, questionCount: 2 });
    await abandon(a.id);
    const b = await startExam({ trackId, questionCount: 2 });
    await finish(b.id);
    const c = await startExam({ trackId, questionCount: 2 });
    expect(c.exam.status).toBe('in_progress');
  });

  it('5 criações concorrentes com examIds distintos → exatamente uma 201, as outras 409, nunca 5xx', async () => {
    const bodies = Array.from({ length: 5 }, () => examBody({ trackId, questionCount: 2 }));
    const rs = await Promise.all(bodies.map((b) => postExam(b)));
    const statuses = rs.map((r) => r.statusCode);
    expect(
      statuses.filter((s) => s >= 500),
      rs.map((r) => r.body).join('\n'),
    ).toEqual([]);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    for (const r of rs) if (r.statusCode !== 201) expectError(r, 409, 'exam_in_progress');
    const active = await h.prisma.exam.count({
      where: { trackId, status: { in: ['in_progress', 'paused'] } },
    });
    expect(active).toBe(1);
  });

  it('3 criações concorrentes com o MESMO examId → uma linha, itens sem duplicar, nunca 5xx', async () => {
    const body = examBody({ trackId, questionCount: 6 });
    const rs = await Promise.all([postExam(body), postExam(body), postExam(body)]);
    for (const r of rs) expect([200, 201], r.body).toContain(r.statusCode);
    expect(rs.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(await h.prisma.exam.count({ where: { id: body.examId as string } })).toBe(1);
    expect(await h.prisma.examQuestion.count({ where: { examId: body.examId as string } })).toBe(6);
  });
});

// ---------- Gabarito ----------

describe('segurança do gabarito e ordem congelada', () => {
  let trackId = '';
  let topic = '';
  let qS!: QuestionDetail;
  let qM!: QuestionDetail;
  let qT!: QuestionDetail;
  const secrets: string[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    topic = await mkTopic(trackId);
    const exp = (): string => {
      const s = `segredoexp${randomUUID().replace(/-/g, '')}`;
      secrets.push(s);
      return s;
    };
    qS = await qSingle(topic, { explanationMd: exp() });
    qM = await qMultiple(topic, { options: opts(5, [0, 2, 4]), explanationMd: exp() });
    qT = await qTrueFalse(topic, true, { explanationMd: exp() });
  });

  it('em andamento: GET sessão, GET questão, PUT e lista não trazem gabarito; ordem estável', async () => {
    const { id } = await startExam({ trackId, questionCount: 3 });
    const pos = await posOf(id);
    const items = await itemsOf(id);
    expectNoLeak(await h.api('GET', `/exams/${id}`), secrets);
    expectNoLeak(await h.api('GET', `/exams${qs({ trackId })}`), secrets);

    for (const q of [qS, qM, qT]) {
      const p = pos.get(q.id)!;
      const frozen = parseIds(items.find((i) => i.position === p)!.optionIds);
      const orders: string[][] = [];
      for (let k = 0; k < 3; k++) {
        const res = await h.api('GET', `/exams/${id}/questions/${p}`);
        expect(res.statusCode, res.body).toBe(200);
        expectNoLeak(res, secrets);
        const v = examQuestionViewSchema.parse(res.json());
        expect(v.revealed).toBe(false);
        expect(v.questionId).toBe(q.id);
        expect(v.position).toBe(p);
        expect(v.type).toBe(q.type);
        expect(v.statementMd).toBe(q.statementMd);
        expect(sorted(v.options.map((o) => o.id))).toEqual(sorted(q.options.map((o) => o.id)));
        for (const o of v.options)
          expect(o.textMd).toBe(q.options.find((x) => x.id === o.id)!.textMd);
        expect(v.selectCount).toBe(q.type === 'multiple' ? 3 : null);
        orders.push(v.options.map((o) => o.id));
      }
      expect(orders[1]).toEqual(orders[0]);
      expect(orders[2]).toEqual(orders[0]);
      expect(orders[0]).toEqual(frozen);
      if (q.type === 'true_false') {
        const v = await getView(id, p);
        expect(v.options.map((o) => o.textMd)).toEqual(['Verdadeiro', 'Falso']);
      }
    }

    const put = await putAnswer(id, pos.get(qS.id)!, correctOf(qS), true);
    expect(put.statusCode, put.body).toBe(200);
    expectNoLeak(put, secrets);
    const putM = await putAnswer(id, pos.get(qM.id)!, [correctOf(qM)[0]!]);
    expect(putM.statusCode, putM.body).toBe(200);
    expectNoLeak(putM, secrets);

    // Pausa/retomada não muda a ordem nem revela nada.
    const pr = await h.api('POST', `/exams/${id}/pause`);
    expect(pr.statusCode, pr.body).toBe(200);
    expectNoLeak(pr, secrets);
    const rr = await h.api('POST', `/exams/${id}/resume`);
    expect(rr.statusCode, rr.body).toBe(200);
    expectNoLeak(rr, secrets);
    const pM = pos.get(qM.id)!;
    expect((await getView(id, pM)).options.map((o) => o.id)).toEqual(
      parseIds(items.find((i) => i.position === pM)!.optionIds),
    );
  });

  it('finalizado: GET da questão traz correction {isCorrect, correctOptionIds, explanationMd}', async () => {
    const { id } = await startExam({ trackId, questionCount: 3 });
    const pos = await posOf(id);
    await save(id, pos.get(qS.id)!, correctOf(qS));
    await save(id, pos.get(qT.id)!, wrongOf(qT));
    await finish(id);
    const expectCorr = async (q: QuestionDetail, isCorrect: boolean, selected: string[]) => {
      const v = await getView(id, pos.get(q.id)!);
      expect(v.revealed).toBe(true);
      if (!v.revealed) return;
      expect(v.correction.isCorrect).toBe(isCorrect);
      expect(sorted(v.correction.correctOptionIds)).toEqual(sorted(correctOf(q)));
      expect(v.correction.explanationMd).toBe(q.explanationMd);
      expect(sorted(v.selectedOptionIds)).toEqual(sorted(selected));
    };
    await expectCorr(qS, true, correctOf(qS));
    await expectCorr(qT, false, wrongOf(qT));
    await expectCorr(qM, false, []); // não respondida = errada
  });
});

// ---------- PUT respostas ----------

describe('PUT /exams/:id/questions/:position', () => {
  let trackId = '';
  let tP = '';
  let qS!: QuestionDetail;
  let qM!: QuestionDetail;
  let qT!: QuestionDetail;
  let qO!: QuestionDetail;

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    tP = await mkTopic(trackId);
    const tO = await mkTopic(trackId);
    qS = await qSingle(tP);
    qM = await qMultiple(tP); // 5 opções, 2 corretas → selectCount 2
    qT = await qTrueFalse(tP, false);
    qO = await qSingle(tO); // fora do exame (opção "de outra questão")
  });

  const start = async () => {
    const s = await startExam({ trackId, questionCount: 3, topicIds: [tP] });
    const pos = await posOf(s.id);
    expect(pos.has(qO.id)).toBe(false);
    return { id: s.id, p: (q: QuestionDetail) => pos.get(q.id)! };
  };

  it('salva seleção (GET reflete), flagged, vazio limpa (answered false)', async () => {
    const { id, p } = await start();
    const r = await save(id, p(qS), [wrongOf(qS)[0]!]);
    expect(r).toMatchObject({ position: p(qS), answered: true, flagged: false });
    expect(r.clock.elapsedMs).toBeGreaterThanOrEqual(0);
    expect((await getView(id, p(qS))).selectedOptionIds).toEqual([wrongOf(qS)[0]!]);
    let s = await getSession(id);
    expect(s.items.find((i) => i.position === p(qS))).toMatchObject({
      answered: true,
      flagged: false,
    });

    const sel = [...correctOf(qM)].reverse();
    expect(await save(id, p(qM), sel, true)).toMatchObject({ answered: true, flagged: true });
    const vm = await getView(id, p(qM));
    expect(sorted(vm.selectedOptionIds)).toEqual(sorted(sel));
    expect(vm.flagged).toBe(true);

    // Só marcar, sem responder.
    expect(await save(id, p(qT), [], true)).toMatchObject({ answered: false, flagged: true });
    s = await getSession(id);
    expect(s.items.find((i) => i.position === p(qT))).toMatchObject({
      answered: false,
      flagged: true,
    });

    // Vazio limpa a resposta (substitui o estado inteiro do item).
    expect(await save(id, p(qS), [])).toMatchObject({ answered: false, flagged: false });
    expect((await getView(id, p(qS))).selectedOptionIds).toEqual([]);
    const row = (await itemsOf(id)).find((i) => i.position === p(qS))!;
    expect(row.answeredAt).toBeNull();
    expect(parseIds(row.selectedOptionIds)).toEqual([]);
    s = await getSession(id);
    expect(s.items.find((i) => i.position === p(qS))!.answered).toBe(false);

    const answeredRow = (await itemsOf(id)).find((i) => i.position === p(qM))!;
    expect(answeredRow.answeredAt).not.toBeNull();
  });

  it('idempotente: o mesmo PUT 2× → 200 e o mesmo estado', async () => {
    const { id, p } = await start();
    const a = await save(id, p(qT), [qT.options[0]!.id], true);
    const b = await save(id, p(qT), [qT.options[0]!.id], true);
    expect([a.position, a.answered, a.flagged]).toEqual([b.position, b.answered, b.flagged]);
    const v = await getView(id, p(qT));
    expect(v.selectedOptionIds).toEqual([qT.options[0]!.id]);
    expect(v.flagged).toBe(true);
    expect(await h.prisma.examQuestion.count({ where: { examId: id } })).toBe(3);
  });

  it('multiple com menos ids que selectCount é aceito (parcial)', async () => {
    const { id, p } = await start();
    expect(await save(id, p(qM), [correctOf(qM)[0]!])).toMatchObject({ answered: true });
  });

  it('400 invalid_selection e o estado não muda', async () => {
    const { id, p } = await start();
    await save(id, p(qS), [correctOf(qS)[0]!]);
    await save(id, p(qM), [correctOf(qM)[0]!]);
    const cases: Array<[string, number, string[]]> = [
      ['id inexistente', p(qS), [randomUUID()]],
      ['opção de outra questão', p(qS), [qO.options[0]!.id]],
      ['opção de outra questão do MESMO exame', p(qS), [qT.options[0]!.id]],
      ['2 ids em single', p(qS), [qS.options[0]!.id, qS.options[1]!.id]],
      ['2 ids em true_false', p(qT), [qT.options[0]!.id, qT.options[1]!.id]],
      ['3 ids em multiple (selectCount 2)', p(qM), qM.options.slice(0, 3).map((o) => o.id)],
      ['ids repetidos', p(qM), [qM.options[0]!.id, qM.options[0]!.id]],
    ];
    for (const [name, pos, sel] of cases) {
      const before = await getView(id, pos);
      const res = await putAnswer(id, pos, sel, true);
      expect(res.statusCode, `${name}: ${res.body}`).toBe(400);
      expect(res.body, name).toContain('invalid_selection');
      const after = await getView(id, pos);
      expect(after.selectedOptionIds, name).toEqual(before.selectedOptionIds);
      expect(after.flagged, name).toBe(before.flagged);
    }
  });

  it('11 ids, flagged ausente, id não-uuid → 400', async () => {
    const { id, p } = await start();
    const eleven = Array.from({ length: 11 }, () => randomUUID());
    expect((await putAnswer(id, p(qM), eleven)).statusCode).toBe(400);
    expect(
      (await h.api('PUT', `/exams/${id}/questions/${p(qS)}`, { selectedOptionIds: [] })).statusCode,
    ).toBe(400);
    expect((await putAnswer(id, p(qS), ['abc'])).statusCode).toBe(400);
  });

  it('posição fora → 404; posição negativa/não numérica e id malformado → 400; exame inexistente → 404', async () => {
    const { id } = await start();
    for (const pos of [3, 999]) {
      expect((await putAnswer(id, pos, [])).statusCode).toBe(404);
      expect((await h.api('GET', `/exams/${id}/questions/${pos}`)).statusCode).toBe(404);
    }
    for (const pos of ['-1', 'x']) {
      expect(
        (
          await h.api('PUT', `/exams/${id}/questions/${pos}`, {
            selectedOptionIds: [],
            flagged: false,
          })
        ).statusCode,
      ).toBe(400);
      expect((await h.api('GET', `/exams/${id}/questions/${pos}`)).statusCode).toBe(400);
    }
    expect((await putAnswer('abc', 0, [])).statusCode).toBe(400);
    expect((await h.api('GET', '/exams/abc')).statusCode).toBe(400);
    expect((await h.api('GET', '/exams/abc/questions/0')).statusCode).toBe(400);
    const ghost = randomUUID();
    expect((await putAnswer(ghost, 0, [])).statusCode).toBe(404);
    expect((await h.api('GET', `/exams/${ghost}`)).statusCode).toBe(404);
    expect((await h.api('GET', `/exams/${ghost}/questions/0`)).statusCode).toBe(404);
    for (const r of ['pause', 'resume', 'finish']) {
      expect((await h.api('POST', `/exams/${ghost}/${r}`)).statusCode).toBe(404);
    }
    expect((await h.api('GET', `/exams/${ghost}/result`)).statusCode).toBe(404);
    expect((await h.api('DELETE', `/exams/${ghost}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/exams/abc')).statusCode).toBe(400);
  });
});

// ---------- Pausa ----------

describe('pausa e retomada', () => {
  let trackId = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    await times(2, () => qSingle(t));
  });

  it('pausa congela o relógio; idempotente; GET da questão e PUT → 409 exam_paused; retomada volta a contar', async () => {
    const LIMIT = 21600;
    const { id } = await startExam({ trackId, questionCount: 2, timeLimitS: LIMIT });
    // 10 min corridos ANTES da pausa (recuo feito só com o exame em andamento).
    await shiftClock(id, 0, 600_000);
    const pr = await h.api('POST', `/exams/${id}/pause`);
    expect(pr.statusCode, pr.body).toBe(200);
    const paused = examSessionSchema.parse(pr.json());
    expect(paused.status).toBe('paused');
    expect(paused.clock.elapsedMs).toBeGreaterThanOrEqual(600_000);
    expect(paused.clock.elapsedMs).toBeLessThan(610_000);
    let row = await examRow(id);
    expect(row.status).toBe('paused');
    expect(row.resumedAt).toBeNull();
    expect(row.elapsedMs).toBeGreaterThanOrEqual(600_000);
    expect(row.elapsedMs).toBeLessThan(610_000);
    const frozen = row.elapsedMs;

    // Congelado: duas leituras separadas no tempo dão o mesmo elapsed.
    const g1 = await getSession(id);
    await pause(50);
    const g2 = await getSession(id);
    expect(g1.clock.elapsedMs).toBe(frozen);
    expect(g2.clock.elapsedMs).toBe(frozen);
    expect(g2.clock.remainingMs).toBe(LIMIT * 1000 - frozen);
    expect(g2.status).toBe('paused');

    // Pausa idempotente.
    const pr2 = await h.api('POST', `/exams/${id}/pause`);
    expect(pr2.statusCode, pr2.body).toBe(200);
    expect(examSessionSchema.parse(pr2.json()).status).toBe('paused');
    expect((await examRow(id)).elapsedMs).toBe(frozen);

    // O relógio pausado é só o acumulado: mudar o acumulado no banco muda a leitura, e nada corre.
    await h.prisma.exam.update({ where: { id }, data: { elapsedMs: 50_000 } });
    expect((await getSession(id)).clock.elapsedMs).toBe(50_000);
    await h.prisma.exam.update({ where: { id }, data: { elapsedMs: frozen } });

    // Conteúdo escondido e escrita bloqueada na pausa.
    const gq = await h.api('GET', `/exams/${id}/questions/0`);
    expectError(gq, 409, 'exam_paused');
    const [item0] = await itemsOf(id);
    const q0 = questionDetailSchema.parse(
      (await h.api('GET', `/questions/${item0!.questionId}`)).json(),
    );
    expect(gq.body).not.toContain(q0.statementMd);
    expectError(await putAnswer(id, 0, [q0.options[0]!.id], true), 409, 'exam_paused');
    const after = (await itemsOf(id))[0]!;
    expect(after.selectedOptionIds).toBeNull();
    expect(after.flagged).toBe(false);

    // Retomada: o tempo da pausa não conta.
    const rr = await h.api('POST', `/exams/${id}/resume`);
    expect(rr.statusCode, rr.body).toBe(200);
    const resumed = examSessionSchema.parse(rr.json());
    expect(resumed.status).toBe('in_progress');
    expect(resumed.clock.elapsedMs).toBeGreaterThanOrEqual(frozen);
    expect(resumed.clock.elapsedMs).toBeLessThan(frozen + 5_000);
    row = await examRow(id);
    expect(row.resumedAt).not.toBeNull();
    const resumedAt = row.resumedAt!.getTime();

    // Retomada idempotente: não reinicia o trecho corrente nem o acumulado.
    const rr2 = await h.api('POST', `/exams/${id}/resume`);
    expect(rr2.statusCode, rr2.body).toBe(200);
    row = await examRow(id);
    expect(row.resumedAt!.getTime()).toBe(resumedAt);
    expect(row.elapsedMs).toBe(frozen);

    // Depois de retomar o tempo volta a correr.
    await shiftClock(id, frozen, 120_000);
    const running = await getSession(id);
    expect(running.clock.elapsedMs).toBeGreaterThanOrEqual(frozen + 120_000);
    expect(running.clock.elapsedMs).toBeLessThan(frozen + 130_000);
    expect(await save(id, 0, [q0.options[0]!.id])).toMatchObject({ answered: true });
    expect((await getView(id, 0)).revealed).toBe(false);

    // Finalizar a partir de paused é permitido; depois, pause/resume → 409 exam_finished.
    expect((await h.api('POST', `/exams/${id}/pause`)).statusCode).toBe(200);
    const res = await finish(id);
    expect(res.exam.status).toBe('finished');
    expect(res.exam.finishReason).toBe('submitted');
    expectError(await h.api('POST', `/exams/${id}/resume`), 409, 'exam_finished');
    expectError(await h.api('POST', `/exams/${id}/pause`), 409, 'exam_finished');
    expect((await examRow(id)).elapsedMs).toBeGreaterThanOrEqual(frozen + 120_000);
  });
});

// ---------- Finalização e nota ----------

describe('finalização, nota e tentativas', () => {
  let trackId = '';
  let domD = '';
  let tD = '';
  let tN = '';
  let q1!: QuestionDetail;
  let q2!: QuestionDetail;
  let q3!: QuestionDetail;
  let q4!: QuestionDetail;
  let q5!: QuestionDetail;
  let domName = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    domName = `Dom-${fx.sfx}`;
    domD = await mkDomain(trackId, domName, 100);
    tD = await mkTopic(trackId, { domainId: domD });
    tN = await mkTopic(trackId); // sem domínio → domainId null no resultado
    q1 = await qSingle(tD, { weight: 1 });
    q2 = await qMultiple(tD, { weight: 2, options: opts(4, [0, 2]) });
    q3 = await qTrueFalse(tD, true, { weight: 3 });
    q4 = await qSingle(tD, { weight: 4 });
    q5 = await qSingle(tN, { weight: 4 });
  });

  const DEFAULT_SCALE = { scoreMin: 100, passScore: 720, scoreMax: 1000, targetScore: null };

  it('pesos 1/2/3/4/4, escala 0..7 (pass 3): earned 5/14 → scaled 3 (meio para cima), passed; snapshot da escala', async () => {
    await patchTrackOk(trackId, { scoreMin: 0, passScore: 3, scoreMax: 7, targetScore: null });
    const { id } = await startExam({ trackId, questionCount: 5, topicIds: [tD, tN] });
    // A escala é copiada NA CRIAÇÃO: mudar a trilha agora não afeta este exame.
    await patchTrackOk(trackId, { passScore: 30, scoreMax: 70 });
    const pos = await posOf(id);
    const p = (q: QuestionDetail): number => pos.get(q.id)!;
    await save(id, p(q1), correctOf(q1)); // certa, w1
    await save(id, p(q2), [correctOf(q2)[0]!]); // multiple parcial = errada, w2
    await save(id, p(q3), [], true); // em branco e marcada = errada, w3
    await save(id, p(q4), correctOf(q4)); // certa, w4
    await save(id, p(q5), [wrongOf(q5)[0]!]); // errada, w4, sem domínio
    const itemsBefore = await itemsOf(id);

    const r = await finish(id);
    // earned = 1 + 4 = 5; total = 1+2+3+4+4 = 14
    // scaled = 0 + floor((2·5·(7−0) + 14) / (2·14)) = floor(84/28) = 3 (2,5 → 3); passed = 3 ≥ 3
    expect(r.score.earnedWeight).toBe(5);
    expect(r.score.totalWeight).toBe(14);
    expect(r.score.pct).toBeCloseTo(5 / 14, 10);
    expect(r.score.scaled).toBe(3);
    expect(r.score.passed).toBe(true);
    expect(r.score.scale).toEqual({ min: 0, max: 7, pass: 3 });

    expect(r.exam.id).toBe(id);
    expect(r.exam.status).toBe('finished');
    expect(r.exam.finishReason).toBe('submitted');
    expect(r.exam.answeredCount).toBe(4);
    expect(r.exam.questionCount).toBe(5);
    expectIso(r.exam.finishedAt);
    expect(r.exam.score).toEqual({ scaled: 3, pct: r.score.pct, passed: true });

    const dD = r.byDomain.find((d) => d.domainId === domD);
    expect(dD).toMatchObject({
      name: domName,
      total: 4,
      correct: 2,
      earnedWeight: 5,
      totalWeight: 10,
    });
    expect(dD!.pct).toBeCloseTo(0.5, 10);
    const dNull = r.byDomain.find((d) => d.domainId === null);
    expect(dNull).toMatchObject({
      name: null,
      total: 1,
      correct: 0,
      earnedWeight: 0,
      totalWeight: 4,
      pct: 0,
    });
    expect(r.byDomain).toHaveLength(2);

    const expectItem = (
      q: QuestionDetail,
      answered: boolean,
      isCorrect: boolean,
      flagged: boolean,
    ) => {
      const row = r.items.find((i) => i.position === p(q));
      expect(row, q.id).toMatchObject({
        questionId: q.id,
        type: q.type,
        weight: q.weight,
        answered,
        isCorrect,
        flagged,
        cardId: null,
        domainName: q === q5 ? null : domName,
      });
      expect(typeof row!.preview).toBe('string');
    };
    expectItem(q1, true, true, false);
    expectItem(q2, true, false, false);
    expectItem(q3, false, false, true);
    expectItem(q4, true, true, false);
    expectItem(q5, true, false, false);
    expect(r.items).toHaveLength(5);

    const row = await examRow(id);
    expect([
      row.status,
      row.finishReason,
      row.earnedWeight,
      row.totalWeight,
      row.scoreScaled,
      row.passed,
    ]).toEqual(['finished', 'submitted', 5, 14, 3, true]);
    expect([row.scaleMin, row.scaleMax, row.passScore]).toEqual([0, 7, 3]);
    const itemsAfter = await itemsOf(id);
    const exp = new Map([
      [q1.id, true],
      [q2.id, false],
      [q3.id, false],
      [q4.id, true],
      [q5.id, false],
    ]);
    for (const i of itemsAfter) expect(i.isCorrect, i.questionId).toBe(exp.get(i.questionId));

    // Tentativas: uma por item RESPONDIDO, id = exam_questions.id.
    const tz = (await readSettings(h)).timezone;
    const answered = itemsBefore.filter((i) => i.questionId !== q3.id);
    const atts = await attemptsOf(itemsBefore.map((i) => i.id));
    expect(sorted(atts.map((a) => a.id))).toEqual(sorted(answered.map((i) => i.id)));
    for (const a of atts) {
      const item = itemsBefore.find((i) => i.id === a.id)!;
      expect(a.source).toBe('exam');
      expect(a.questionId).toBe(item.questionId);
      expect(a.questionVersion).toBe(item.questionVersion);
      expect(a.isCorrect).toBe(exp.get(item.questionId));
      expect(a.responseMs).toBeNull();
      expect(a.answeredAt.getTime()).toBe(item.answeredAt!.getTime());
      expect(dayKeyOf(a.studyDay)).toBe(localDayKey(item.answeredAt!, tz));
    }

    // finish idempotente: mesmo resultado, sem novas tentativas.
    const r2 = await finish(id);
    expect(r2).toEqual(r);
    expect(await attemptsOf(itemsBefore.map((i) => i.id))).toHaveLength(4);
    expect(await getResult(id)).toEqual(r);

    // Imutável: mudar a escala da trilha não muda o resultado gravado.
    await patchTrackOk(trackId, DEFAULT_SCALE);
    expect(await getResult(id)).toEqual(r);

    // Nenhuma escrita depois de finished.
    expectError(await putAnswer(id, p(q3), correctOf(q3)), 409, 'exam_finished');
    expectError(await h.api('DELETE', `/exams/${id}`), 409, 'exam_finished');
    expectError(await h.api('POST', `/exams/${id}/pause`), 409, 'exam_finished');
    const i3 = (await itemsOf(id)).find((i) => i.questionId === q3.id)!;
    expect(i3.selectedOptionIds === null || parseIds(i3.selectedOptionIds).length === 0).toBe(true);
    expect(await getResult(id)).toEqual(r);
  });

  it('escala padrão 100..1000: earned 7/14 → 550, reprovado; 2 tentativas', async () => {
    await patchTrackOk(trackId, DEFAULT_SCALE);
    const { id } = await startExam({ trackId, questionCount: 5, topicIds: [tD, tN] });
    const pos = await posOf(id);
    await save(id, pos.get(q3.id)!, correctOf(q3)); // w3
    await save(id, pos.get(q5.id)!, correctOf(q5)); // w4
    const items = await itemsOf(id);
    const r = await finish(id);
    // scaled = 100 + floor((2·7·900 + 14) / 28) = 100 + floor(12614/28) = 100 + 450 = 550
    expect(r.score).toMatchObject({ earnedWeight: 7, totalWeight: 14, scaled: 550, passed: false });
    expect(r.score.pct).toBeCloseTo(0.5, 10);
    expect(r.score.scale).toEqual({ min: 100, max: 1000, pass: 720 });
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(2);
  });

  it('tudo em branco: nota mínima, 0 tentativas, todos isCorrect false', async () => {
    await patchTrackOk(trackId, DEFAULT_SCALE);
    const { id } = await startExam({ trackId, questionCount: 5, topicIds: [tD, tN] });
    const items = await itemsOf(id);
    const r = await finish(id);
    // scaled = 100 + floor((0 + 14) / 28) = 100
    expect(r.score).toMatchObject({
      earnedWeight: 0,
      totalWeight: 14,
      pct: 0,
      scaled: 100,
      passed: false,
    });
    expect(r.exam.answeredCount).toBe(0);
    expect(r.items.every((i) => !i.answered && !i.isCorrect)).toBe(true);
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(0);
  });

  it('GET /result antes de finalizar → 409 exam_not_finished', async () => {
    const { id } = await startExam({ trackId, questionCount: 2, topicIds: [tD] });
    expectError(await h.api('GET', `/exams/${id}/result`), 409, 'exam_not_finished');
    expect((await h.api('POST', `/exams/${id}/pause`)).statusCode).toBe(200);
    expectError(await h.api('GET', `/exams/${id}/result`), 409, 'exam_not_finished');
  });
});

describe('finish concorrente', () => {
  let trackId = '';
  let pool: QuestionDetail[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    pool = await times(6, () => qSingle(t));
  });

  it('5 finish em paralelo → mesma nota, tentativas = respondidos, nunca 5xx', async () => {
    const { id } = await startExam({ trackId, questionCount: 6 });
    const items = await itemsOf(id);
    const byQ = (qid: string) => pool.find((q) => q.id === qid)!;
    for (const i of items.slice(0, 2)) await save(id, i.position, correctOf(byQ(i.questionId)));
    for (const i of items.slice(2, 4)) await save(id, i.position, [wrongOf(byQ(i.questionId))[0]!]);
    const rs = await Promise.all(
      Array.from({ length: 5 }, () => h.api('POST', `/exams/${id}/finish`)),
    );
    for (const r of rs) expect(r.statusCode, r.body).toBe(200);
    const results = rs.map((r) => examResultSchema.parse(r.json()));
    for (const r of results) expect(r).toEqual(results[0]);
    // earned 2, total 6 → 100 + floor((2·2·900 + 6)/12) = 100 + floor(3606/12) = 100 + 300 = 400
    expect(results[0]!.score).toMatchObject({
      earnedWeight: 2,
      totalWeight: 6,
      scaled: 400,
      passed: false,
    });
    const atts = await attemptsOf(items.map((i) => i.id));
    expect(atts).toHaveLength(4);
    expect(
      await h.prisma.questionAttempt.count({
        where: { questionId: { in: items.map((i) => i.questionId) }, source: 'exam' },
      }),
    ).toBe(4);
  });

  it('PUT e finish concorrentes: nunca 5xx; resposta aceita só se antes da finalização', async () => {
    const { id } = await startExam({ trackId, questionCount: 6 });
    const items = await itemsOf(id);
    const target = items[0]!;
    const q = pool.find((x) => x.id === target.questionId)!;
    const [put, fin] = await Promise.all([
      putAnswer(id, target.position, correctOf(q)),
      h.api('POST', `/exams/${id}/finish`),
    ]);
    expect(fin.statusCode, fin.body).toBe(200);
    expect([200, 409], put.body).toContain(put.statusCode);
    const r = examResultSchema.parse(fin.json());
    const it0 = r.items.find((i) => i.position === target.position)!;
    if (put.statusCode === 409) {
      expect(put.body).toContain('exam_finished');
      expect(it0.answered).toBe(false);
    } else {
      expect(it0).toMatchObject({ answered: true, isCorrect: true });
    }
    // O resultado gravado e as tentativas são coerentes entre si.
    const atts = await attemptsOf(items.map((i) => i.id));
    expect(atts).toHaveLength(r.items.filter((i) => i.answered).length);
    expect(await getResult(id)).toEqual(r);
  });
});

// ---------- Expiração ----------

describe('expiração por tempo (lazy)', () => {
  let trackId = '';
  let pool: QuestionDetail[] = [];
  const LIMIT_MS = 60_000;

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    pool = await times(4, () => qSingle(t));
  });

  const qOf = (qid: string): QuestionDetail => pool.find((q) => q.id === qid)!;
  const start60 = () => startExam({ trackId, questionCount: 2, timeLimitS: 60 });

  it('PUT depois de limite+carência → 409 exam_finished, resposta não gravada; vira time_up com finished_at = prazo', async () => {
    const { id } = await start60();
    const items = await itemsOf(id);
    const resumedAt = await shiftClock(id, 0, LIMIT_MS + 3_000 + 5_000);
    const res = await putAnswer(id, 0, correctOf(qOf(items[0]!.questionId)), true);
    expectError(res, 409, 'exam_finished');
    const item = (await itemsOf(id))[0]!;
    expect(item.selectedOptionIds).toBeNull();
    expect(item.answeredAt).toBeNull();
    expect(item.flagged).toBe(false);

    const row = await examRow(id);
    expect(row.status).toBe('finished');
    expect(row.finishReason).toBe('time_up');
    expect(
      Math.abs(row.finishedAt!.getTime() - (resumedAt.getTime() + LIMIT_MS)),
    ).toBeLessThanOrEqual(2);
    expect(row.elapsedMs).toBe(LIMIT_MS);
    expect(row.resumedAt).toBeNull();

    const s = await getSession(id);
    expect(s.status).toBe('finished');
    expect(s.finishReason).toBe('time_up');
    expect(s.clock.elapsedMs).toBe(LIMIT_MS);
    expect(s.clock.remainingMs).toBe(0);

    // finish depois disso devolve o gravado (não troca para submitted).
    const r = await finish(id);
    expect(r.exam.finishReason).toBe('time_up');
    expect(Date.parse(r.exam.finishedAt!)).toBe(row.finishedAt!.getTime());
    expect(r.exam.answeredCount).toBe(0);
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(0);
  });

  it('o próximo GET /exams/:id finaliza; finished_at = resumed_at + (limite − elapsed anterior)', async () => {
    const { id } = await start60();
    const items = await itemsOf(id);
    await save(id, 0, correctOf(qOf(items[0]!.questionId)));
    // 30 s de trechos anteriores + 40 s no trecho corrente = 70 s ≥ 63 s.
    const resumedAt = await shiftClock(id, 30_000, 40_000);
    const s = await getSession(id);
    expect(s.status).toBe('finished');
    expect(s.finishReason).toBe('time_up');
    expect(s.clock.elapsedMs).toBe(LIMIT_MS);
    const row = await examRow(id);
    expect(
      Math.abs(row.finishedAt!.getTime() - (resumedAt.getTime() + 30_000)),
    ).toBeLessThanOrEqual(2);
    expect(row.elapsedMs).toBe(LIMIT_MS);
    // A resposta salva antes do prazo conta e gera tentativa.
    const r = await getResult(id);
    expect(r.exam.answeredCount).toBe(1);
    expect(r.score).toMatchObject({ earnedWeight: 1, totalWeight: 2 });
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(1);
  });

  it('dentro da carência (limite + 2 s) a resposta ainda é aceita e gravada', async () => {
    const { id } = await start60();
    const items = await itemsOf(id);
    await shiftClock(id, 0, LIMIT_MS + 2_000);
    const sel = correctOf(qOf(items[1]!.questionId));
    expect(await save(id, 1, sel)).toMatchObject({ answered: true });
    expect(parseIds((await itemsOf(id))[1]!.selectedOptionIds)).toEqual(sel);
    // Passada a carência, o GET finaliza e a resposta aceita entra no resultado.
    await shiftClock(id, 0, LIMIT_MS + 10_000);
    expect((await getSession(id)).status).toBe('finished');
    const r = await getResult(id);
    expect(r.items.find((i) => i.position === 1)).toMatchObject({
      answered: true,
      isCorrect: true,
    });
  });

  it('pause em exame expirado → 409 exam_finished (e fica time_up); resume também 409', async () => {
    const { id } = await start60();
    await shiftClock(id, 0, LIMIT_MS + 8_000);
    expectError(await h.api('POST', `/exams/${id}/pause`), 409, 'exam_finished');
    const row = await examRow(id);
    expect([row.status, row.finishReason]).toEqual(['finished', 'time_up']);
    expectError(await h.api('POST', `/exams/${id}/resume`), 409, 'exam_finished');
  });

  it('GET da questão de exame expirado finaliza e responde como finalizado (sem 5xx)', async () => {
    const { id } = await start60();
    await shiftClock(id, 0, LIMIT_MS + 8_000);
    const res = await h.api('GET', `/exams/${id}/questions/0`);
    expect(res.statusCode, res.body).toBeLessThan(500);
    const row = await examRow(id);
    expect([row.status, row.finishReason]).toEqual(['finished', 'time_up']);
    if (res.statusCode === 200)
      expect(examQuestionViewSchema.parse(res.json()).revealed).toBe(true);
  });

  it('GET /exams (lista) finaliza preguiçosamente os ativos expirados', async () => {
    const { id } = await start60();
    const resumedAt = await shiftClock(id, 30_000, 40_000);
    const res = await h.api('GET', `/exams${qs({ trackId, pageSize: 100 })}`);
    expect(res.statusCode, res.body).toBe(200);
    const page = examsPageSchema.parse(res.json());
    const it0 = page.items.find((i) => i.id === id)!;
    expect(it0.status).toBe('finished');
    expect(it0.finishReason).toBe('time_up');
    expect(it0.score).not.toBeNull();
    expect(
      Math.abs(Date.parse(it0.finishedAt!) - (resumedAt.getTime() + 30_000)),
    ).toBeLessThanOrEqual(2);
    expect((await examRow(id)).status).toBe('finished');
  });

  it('criação finaliza o ativo expirado da trilha e cria o novo', async () => {
    const { id } = await start60();
    await shiftClock(id, 0, LIMIT_MS + 8_000);
    const n = await startExam({ trackId, questionCount: 2, timeLimitS: 60 });
    expect(n.exam.status).toBe('in_progress');
    const row = await examRow(id);
    expect([row.status, row.finishReason]).toEqual(['finished', 'time_up']);
  });

  it('sem limite nunca expira; pausado não expira', async () => {
    const { id } = await startExam({ trackId, questionCount: 2, timeLimitS: null });
    await shiftClock(id, 0, 10 * 3600_000);
    const s = await getSession(id);
    expect(s.status).toBe('in_progress');
    expect(s.clock.remainingMs).toBeNull();
    expect(s.clock.elapsedMs).toBeGreaterThanOrEqual(10 * 3600_000);
    const items = await itemsOf(id);
    expect(await save(id, 0, correctOf(qOf(items[0]!.questionId)))).toMatchObject({
      answered: true,
    });
    await abandon(id);

    const b = await start60();
    expect((await h.api('POST', `/exams/${b.id}/pause`)).statusCode).toBe(200);
    await h.prisma.exam.update({ where: { id: b.id }, data: { elapsedMs: 50_000 } });
    await pause(30);
    const sb = await getSession(b.id);
    expect(sb.status).toBe('paused');
    expect(sb.clock.elapsedMs).toBe(50_000);
    expect(sb.clock.remainingMs).toBe(10_000);
  });
});

// ---------- Edição/remoção no meio ----------

describe('edição e remoção de questão durante o simulado (snapshot)', () => {
  let trackId = '';
  let topic = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    topic = await mkTopic(trackId);
  });

  it('PATCH (isCorrect, remove opção, peso) e DELETE: changed/deleted, conteúdo exibido, correção pelo snapshot', async () => {
    const q1 = await qSingle(topic, { options: opts(4, [0]) });
    const q2 = await qSingle(topic, { options: opts(4, [1]) });
    const { id } = await startExam({ trackId, questionCount: 2 });
    const pos = await posOf(id);
    const p1 = pos.get(q1.id)!;
    const p2 = pos.get(q2.id)!;
    const frozen1 = parseIds((await itemsOf(id)).find((i) => i.position === p1)!.optionIds);
    await save(id, p1, [q1.options[0]!.id]); // certa na época
    await save(id, p2, correctOf(q2));

    const pr = await h.api('PATCH', `/questions/${q1.id}`, {
      weight: 50,
      options: [
        { id: q1.options[0]!.id, textMd: q1.options[0]!.textMd, isCorrect: false },
        { id: q1.options[1]!.id, textMd: q1.options[1]!.textMd, isCorrect: true },
        { id: q1.options[2]!.id, textMd: q1.options[2]!.textMd, isCorrect: false },
      ],
    });
    expect(pr.statusCode, pr.body).toBe(200);
    expect(questionDetailSchema.parse(pr.json()).version).toBe(2);
    expect((await h.api('DELETE', `/questions/${q2.id}`)).statusCode).toBe(204);

    const s = await getSession(id);
    expect(s.items.find((i) => i.position === p1)).toMatchObject({
      changed: true,
      deleted: false,
      answered: true,
    });
    expect(s.items.find((i) => i.position === p2)).toMatchObject({ deleted: true, answered: true });

    const v1 = await getView(id, p1);
    expect(v1.changed).toBe(true);
    expect(v1.options.map((o) => o.id)).toEqual(frozen1); // inclui a opção soft-deleted
    expect(v1.options.find((o) => o.id === q1.options[3]!.id)!.textMd).toBe(q1.options[3]!.textMd);
    const res2 = await h.api('GET', `/exams/${id}/questions/${p2}`);
    expect(res2.statusCode, res2.body).toBe(200);
    expectNoLeak(res2);
    const v2 = examQuestionViewSchema.parse(res2.json());
    expect(v2.deleted).toBe(true);
    expect(v2.statementMd).toBe(q2.statementMd);

    const r = await finish(id);
    expect(r.items.find((i) => i.position === p1)).toMatchObject({ isCorrect: true, weight: 1 });
    expect(r.items.find((i) => i.position === p2)).toMatchObject({ isCorrect: true, weight: 1 });
    expect(r.score).toMatchObject({ earnedWeight: 2, totalWeight: 2, scaled: 1000, passed: true });

    const items = await itemsOf(id);
    const atts = await attemptsOf(items.map((i) => i.id));
    expect(atts).toHaveLength(2);
    const a1 = atts.find((a) => a.questionId === q1.id)!;
    expect(a1.questionVersion).toBe(1);
    expect(a1.isCorrect).toBe(true);
    expect(items.find((i) => i.position === p1)!.questionVersion).toBe(1);

    const after1 = await getView(id, p1);
    expect(after1.revealed).toBe(true);
    if (after1.revealed) {
      expect(after1.correction.correctOptionIds).toEqual([q1.options[0]!.id]);
      expect(after1.correction.isCorrect).toBe(true);
    }
    const after2 = await getView(id, p2);
    expect(after2.deleted).toBe(true);
  });
});

// ---------- Listagem ----------

describe('GET /exams: listagem, filtros e paginação', () => {
  let trackId = '';
  let pool: QuestionDetail[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    pool = await times(2, () => qSingle(t));
  });

  it('ExamSummary, filtros active/finished/abandoned, ordem started_at desc, pageSize=1 sem repetir', async () => {
    const qOf = (qid: string): QuestionDetail => pool.find((q) => q.id === qid)!;
    const e1 = await startExam({ trackId, questionCount: 2, timeLimitS: 600 });
    await save(e1.id, 0, correctOf(qOf((await itemsOf(e1.id))[0]!.questionId)));
    await finish(e1.id);
    await pause(20);
    const e2 = await startExam({ trackId, questionCount: 2 });
    await abandon(e2.id);
    await pause(20);
    const e3 = await startExam({ trackId, questionCount: 2 });
    await finish(e3.id);
    await pause(20);
    const e4 = await startExam({ trackId, questionCount: 2 });
    await save(e4.id, 1, [qOf((await itemsOf(e4.id))[1]!.questionId).options[0]!.id]);
    expect((await h.api('POST', `/exams/${e4.id}/pause`)).statusCode).toBe(200);

    const list = async (params: Record<string, string | number | undefined>) => {
      const res = await h.api('GET', `/exams${qs({ trackId, ...params })}`);
      expect(res.statusCode, res.body).toBe(200);
      return examsPageSchema.parse(res.json());
    };

    const all = await list({ pageSize: 100 });
    expect(all.total).toBe(4);
    expect(all.items.map((i) => i.id)).toEqual([e4.id, e3.id, e2.id, e1.id]);
    for (let i = 1; i < all.items.length; i++) {
      expect(Date.parse(all.items[i - 1]!.startedAt)).toBeGreaterThanOrEqual(
        Date.parse(all.items[i]!.startedAt),
      );
    }
    const s1 = all.items.find((i) => i.id === e1.id)!;
    expect(s1).toMatchObject({
      trackId,
      mode: 'custom',
      status: 'finished',
      finishReason: 'submitted',
      questionCount: 2,
      answeredCount: 1,
      timeLimitS: 600,
    });
    expect(s1.score).toMatchObject({ scaled: 550, passed: false }); // 100 + floor((2·1·900 + 2)/4) = 550
    expectIso(s1.finishedAt);
    const s4 = all.items.find((i) => i.id === e4.id)!;
    expect(s4).toMatchObject({
      status: 'paused',
      finishReason: null,
      finishedAt: null,
      score: null,
      answeredCount: 1,
    });
    const s2 = all.items.find((i) => i.id === e2.id)!;
    expect(s2).toMatchObject({ status: 'abandoned', score: null });

    expect((await list({ status: 'active' })).items.map((i) => i.id)).toEqual([e4.id]);
    expect((await list({ status: 'finished' })).items.map((i) => i.id)).toEqual([e3.id, e1.id]);
    expect((await list({ status: 'abandoned' })).items.map((i) => i.id)).toEqual([e2.id]);
    expect((await list({ status: 'finished' })).total).toBe(2);

    const seen: string[] = [];
    for (let page = 1; page <= 4; page++) {
      const p = await list({ pageSize: 1, page });
      expect(p.page).toBe(page);
      expect(p.pageSize).toBe(1);
      expect(p.total).toBe(4);
      expect(p.items).toHaveLength(1);
      seen.push(p.items[0]!.id);
    }
    expect(new Set(seen).size).toBe(4);
    expect((await list({ pageSize: 1, page: 5 })).items).toEqual([]);
  });

  it.each([
    ['status inválido', 'status=paused'],
    ['status desconhecido', 'status=xyz'],
    ['page=0', 'page=0'],
    ['pageSize=0', 'pageSize=0'],
    ['pageSize=101', 'pageSize=101'],
    ['trackId malformado', 'trackId=abc'],
  ])('%s → 400', async (_n, query) => {
    const res = await h.api('GET', `/exams?${query}`);
    expect(res.statusCode, res.body).toBe(400);
  });
});

// ---------- Abandono ----------

describe('DELETE /exams/:id (abandono) e estados terminais', () => {
  let trackId = '';
  let pool: QuestionDetail[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    const t = await mkTopic(trackId);
    pool = await times(2, () => qSingle(t));
  });

  it('204; GET mostra abandoned; sem tentativas; toda escrita → 409; permite criar outro', async () => {
    const { id } = await startExam({ trackId, questionCount: 2 });
    const items = await itemsOf(id);
    const q0 = pool.find((q) => q.id === items[0]!.questionId)!;
    await save(id, 0, correctOf(q0));
    const del = await h.api('DELETE', `/exams/${id}`);
    expect(del.statusCode).toBe(204);
    expect(del.body).toBe('');
    const s = await getSession(id);
    expect(s.status).toBe('abandoned');
    expect(s.finishReason).toBeNull();
    const row = await examRow(id);
    expect([row.status, row.earnedWeight, row.scoreScaled, row.passed]).toEqual([
      'abandoned',
      null,
      null,
      null,
    ]);
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(0);

    expectError(await putAnswer(id, 1, []), 409, 'exam_not_active');
    expectError(await h.api('GET', `/exams/${id}/questions/0`), 409, 'exam_not_active');
    expectError(await h.api('POST', `/exams/${id}/pause`), 409, 'exam_not_active');
    expectError(await h.api('POST', `/exams/${id}/resume`), 409, 'exam_not_active');
    expectError(await h.api('POST', `/exams/${id}/finish`), 409, 'exam_not_active');
    expectError(await h.api('GET', `/exams/${id}/result`), 409, 'exam_not_finished');
    // DELETE é idempotente: abandonar de novo um simulado já abandonado responde 204 (o ADR só
    // prevê 409 para simulado FINALIZADO).
    expect((await h.api('DELETE', `/exams/${id}`)).statusCode).toBe(204);
    expect(await attemptsOf(items.map((i) => i.id))).toHaveLength(0);
    expect((await examRow(id)).status).toBe('abandoned');

    const n = await startExam({ trackId, questionCount: 2 });
    expect(n.exam.status).toBe('in_progress');
  });

  it('abandonar um pausado funciona; DELETE de finalizado → 409 exam_finished', async () => {
    const a = await startExam({ trackId, questionCount: 2 });
    expect((await h.api('POST', `/exams/${a.id}/pause`)).statusCode).toBe(200);
    await abandon(a.id);
    expect((await getSession(a.id)).status).toBe('abandoned');
    const b = await startExam({ trackId, questionCount: 2 });
    await finish(b.id);
    expectError(await h.api('DELETE', `/exams/${b.id}`), 409, 'exam_finished');
    expect((await getSession(b.id)).status).toBe('finished');
  });
});
