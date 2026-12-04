import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  domainSchema,
  examCardsResultSchema,
  examQuestionViewSchema,
  examResultSchema,
  examSessionSchema,
  questionDetailSchema,
  queueResponseSchema,
  topicSchema,
} from '@cortex/shared';
import type {
  CardDetail,
  ExamCardsResult,
  ExamQuestionView,
  ExamResult,
  ExamSession,
  QuestionDetail,
  QueueResponse,
  Settings,
} from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, ancient, snapshotSettings } from './helpers/fixtures.js';

// Contrato: docs/adr/0004-mvp3.md (API → POST /exams/:id/cards; Imutabilidade do resultado;
// Riscos → Flashcards duplicados; Unidade A4), packages/shared/src/schemas/exam.ts
// (examCardsBodySchema/examCardsResultSchema) e o formato de packages/shared/src/lib/exam-card.ts
// (front = enunciado + "\n\n" + "A) …" por linha na ordem CONGELADA; back = "**Resposta:** A, C" na
// ordem exibida + "\n\n" + explicação se houver).
// Banco real do usuário: trilhas, temas e questões próprios marcados com fx.sfx. A tag 'simulado' é
// compartilhada com dados reais, então nada aqui conta cards por tag: só pelos cardIds devolvidos ou
// pelo enunciado (único) no front. Limpeza na ordem das FKs (exam_questions.card_id é NoAction):
// tentativas → exames (itens em cascata) → questões → cards (fx.cleanup) → trilhas.
let h: Harness;
const fx = new Fixtures(() => h);
const questionIds = new Set<string>();
const examIds = new Set<string>();
const openExams = new Set<string>();
let restoreSettings: () => Promise<void> = async () => {};

const T = 60_000;

beforeAll(async () => {
  h = await setupHarness();
  restoreSettings = await snapshotSettings(h);
});

afterEach(async () => {
  if (!h) return;
  for (const id of openExams) await h.api('DELETE', `/exams/${id}`);
  openExams.clear();
});

afterAll(async () => {
  if (!h) return;
  const { prisma } = h;
  await restoreSettings();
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
    // exam_questions saem em cascade com o exame; precisa ser ANTES dos cards (card_id NoAction).
    await prisma.exam.deleteMany({ where: { id: { in: chunk } } });
  }
  for (let i = 0; i < qIds.length; i += 500) {
    const ids = qIds.slice(i, i + 500);
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.examQuestion.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  // fx.cleanup: card_reviews → card_tags → review_items → cards (ids capturados + front com sfx),
  // tags com sfx (nunca 'simulado') e trilhas.
  await fx.cleanup();
  await h.close();
}, 120_000);

// ---------- helpers ----------

type Body = Record<string, unknown>;
type Revealed = Extract<ExamQuestionView, { revealed: true }>;

const marker = (): string => `${fx.sfx} ${randomUUID()}`;
const sorted = <T>(a: readonly T[]): T[] => [...a].sort();
const letter = (i: number): string => String.fromCharCode(65 + i);

const opts = (n: number, correct: number[]): Array<{ textMd: string; isCorrect: boolean }> =>
  Array.from({ length: n }, (_, i) => ({ textMd: `opção ${i + 1}`, isCorrect: correct.includes(i) }));

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', payload);
  if (res.statusCode === 201) {
    const id = (res.json() as { id?: unknown }).id;
    if (typeof id === 'string') questionIds.add(id);
  }
  expect(res.statusCode, res.body.slice(0, 500)).toBe(201);
  return questionDetailSchema.parse(res.json());
}
const qSingle = (topicId: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'single',
    statementMd: `Enunciado ${marker()}`,
    explanationMd: `Explicação ${randomUUID()}`,
    options: opts(4, [1]),
    topicId,
    ...extra,
  });
const qMultiple = (topicId: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'multiple',
    statementMd: `Enunciado ${marker()}`,
    explanationMd: `Explicação ${randomUUID()}`,
    options: opts(5, [0, 2]),
    topicId,
    ...extra,
  });

const correctOf = (q: QuestionDetail): string[] =>
  q.options.filter((o) => o.isCorrect).map((o) => o.id);
const wrongOf = (q: QuestionDetail): string[] =>
  q.options.filter((o) => !o.isCorrect).map((o) => o.id);

async function mkDomain(trackId: string, name: string, weightPercent: number): Promise<string> {
  const res = await h.api('POST', `/tracks/${trackId}/domains`, { name, weightPercent });
  expect([200, 201], res.body).toContain(res.statusCode);
  return domainSchema.parse(res.json()).id;
}

async function mkTopic(trackId: string, o: { domainId?: string } = {}): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, name: `topic ${marker()}`, ...o });
  expect([200, 201], res.body).toContain(res.statusCode);
  return topicSchema.parse(res.json()).id;
}

function expectError(res: LightMyRequestResponse, status: number, code?: string): void {
  expect(res.statusCode, res.body).toBe(status);
  if (code) expect(res.body).toContain(code);
}

async function startExam(i: {
  trackId: string;
  questionCount: number;
  topicIds?: string[];
  timeLimitS?: number | null;
}): Promise<string> {
  const examId = randomUUID();
  examIds.add(examId);
  openExams.add(examId);
  const res = await h.api('POST', '/exams', {
    examId,
    mode: 'custom',
    timeLimitS: null,
    ...i,
  });
  expect(res.statusCode, res.body).toBe(201);
  const exam = examSessionSchema.parse((res.json() as { exam: unknown }).exam);
  expect(exam.id).toBe(examId);
  expect(exam.questionCount).toBe(i.questionCount);
  return examId;
}

async function save(id: string, pos: number, sel: string[]): Promise<void> {
  const res = await h.api('PUT', `/exams/${id}/questions/${pos}`, {
    selectedOptionIds: sel,
    flagged: false,
  });
  expect(res.statusCode, res.body).toBe(200);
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

async function getSession(id: string): Promise<ExamSession> {
  const res = await h.api('GET', `/exams/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return examSessionSchema.parse(res.json());
}

async function revealed(id: string, pos: number): Promise<Revealed> {
  const res = await h.api('GET', `/exams/${id}/questions/${pos}`);
  expect(res.statusCode, res.body.slice(0, 500)).toBe(200);
  const v = examQuestionViewSchema.parse(res.json());
  if (!v.revealed) throw new Error(`questão ${pos} não revelada após finished`);
  return v;
}

const itemsOf = (examId: string) =>
  h.prisma.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' } });

async function posOf(examId: string): Promise<Map<string, number>> {
  const items = await itemsOf(examId);
  return new Map(items.map((i) => [i.questionId, i.position]));
}

/** POST cru: registra todo cardId devolvido para a limpeza, inclusive em respostas inesperadas. */
async function postCards(id: string, body: unknown = {}): Promise<LightMyRequestResponse> {
  const res = await h.api('POST', `/exams/${id}/cards`, body);
  if (res.statusCode === 200) {
    const ids = (res.json() as { cardIds?: unknown }).cardIds;
    if (Array.isArray(ids)) for (const c of ids) if (typeof c === 'string') fx.cardIds.add(c);
  }
  return res;
}

async function cardsOk(id: string, body: unknown = {}): Promise<ExamCardsResult> {
  const res = await postCards(id, body);
  expect(res.statusCode, res.body).toBe(200);
  const r = examCardsResultSchema.parse(res.json());
  expect(new Set(r.cardIds).size, 'cardIds sem repetição').toBe(r.cardIds.length);
  expect(r.cardIds, 'cardIds = cards criados').toHaveLength(r.created);
  return r;
}

const countFront = (needle: string): Promise<number> =>
  h.prisma.card.count({ where: { frontMd: { contains: needle } } });

const skippedOf = (r: ExamCardsResult, reason: 'already_created' | 'too_long'): number[] =>
  sorted(r.skipped.filter((s) => s.reason === reason).map((s) => s.position));

/** Front/back esperados a partir da visão revelada (ordem congelada + gabarito do snapshot). */
function expectedMd(v: Revealed): { frontMd: string; backMd: string } {
  const frontMd = `${v.statementMd}\n\n${v.options.map((o, k) => `${letter(k)}) ${o.textMd}`).join('\n')}`;
  const correct = new Set(v.correction.correctOptionIds);
  const letters = v.options.flatMap((o, k) => (correct.has(o.id) ? [letter(k)] : []));
  let backMd = `**Resposta:** ${letters.join(', ')}`;
  if (v.correction.explanationMd.trim().length > 0) backMd += `\n\n${v.correction.explanationMd}`;
  return { frontMd, backMd };
}

/** Recua o relógio: o trecho corrente começou `agoMs` atrás, com `elapsedMs` acumulado antes. */
async function shiftClock(examId: string, elapsedMs: number, agoMs: number): Promise<void> {
  await h.prisma.exam.update({
    where: { id: examId },
    data: { elapsedMs, resumedAt: new Date(Date.now() - agoMs) },
  });
}

/**
 * Cenário padrão (6 itens): 2 corretas, 2 erradas, 1 em branco, 1 multiple parcial (errada).
 * Questões num tema PRÓPRIO, então o exame (custom, topicIds=[tema]) tem exatamente estas 6.
 */
interface Scenario {
  id: string;
  topicId: string;
  correct: QuestionDetail[];
  wrong: QuestionDetail[];
  blank: QuestionDetail;
  partial: QuestionDetail;
  all: QuestionDetail[];
  targets: QuestionDetail[];
  pos: Map<string, number>;
  p: (q: QuestionDetail) => number;
  targetPos: number[];
  correctPos: number[];
  result: ExamResult;
}

async function scenario(trackId: string, domainId?: string): Promise<Scenario> {
  const topicId = await mkTopic(trackId, domainId ? { domainId } : {});
  const c1 = await qSingle(topicId, { weight: 2 });
  const c2 = await qSingle(topicId);
  const w1 = await qSingle(topicId, { weight: 3 });
  const w2 = await qSingle(topicId);
  const blank = await qSingle(topicId, { explanationMd: '' });
  const partial = await qMultiple(topicId);
  const all = [c1, c2, w1, w2, blank, partial];
  const id = await startExam({ trackId, questionCount: 6, topicIds: [topicId] });
  const pos = await posOf(id);
  expect(sorted([...pos.keys()])).toEqual(sorted(all.map((q) => q.id)));
  const p = (q: QuestionDetail): number => pos.get(q.id)!;
  await save(id, p(c1), correctOf(c1));
  await save(id, p(c2), correctOf(c2));
  await save(id, p(w1), [wrongOf(w1)[0]!]);
  await save(id, p(w2), [wrongOf(w2)[2]!]);
  await save(id, p(partial), [correctOf(partial)[0]!]);
  const result = await finish(id);
  const targets = [w1, w2, blank, partial];
  for (const q of targets) {
    expect(result.items.find((i) => i.position === p(q))!.isCorrect, q.id).toBe(false);
  }
  for (const q of [c1, c2]) {
    expect(result.items.find((i) => i.position === p(q))!.isCorrect, q.id).toBe(true);
  }
  return {
    id,
    topicId,
    correct: [c1, c2],
    wrong: [w1, w2],
    blank,
    partial,
    all,
    targets,
    pos,
    p,
    targetPos: sorted(targets.map(p)),
    correctPos: sorted([c1, c2].map(p)),
    result,
  };
}

async function getCard(id: string): Promise<CardDetail> {
  return fx.getCard(id);
}

/** cardId gravado por posição, pelo resultado público. */
async function cardIdByPos(examId: string): Promise<Map<number, string | null>> {
  const r = await getResult(examId);
  return new Map(r.items.map((i) => [i.position, i.cardId]));
}

// ---------- 401 / 404 / 409 ----------

describe('POST /exams/:id/cards: autenticação, existência e estado', () => {
  let trackId = '';
  let topicId = '';
  let qs: QuestionDetail[] = [];

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    topicId = await mkTopic(trackId);
    qs = [await qSingle(topicId), await qSingle(topicId)];
  }, T);

  it('401 sem cookie (exame finalizado real; nada é criado)', async () => {
    const id = await startExam({ trackId, questionCount: 2, topicIds: [topicId] });
    await finish(id);
    const res = await h.anon('POST', `/exams/${id}/cards`, {});
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
    for (const i of await itemsOf(id)) expect(i.cardId).toBeNull();
    for (const q of qs) expect(await countFront(q.statementMd)).toBe(0);
  }, T);

  it('404 exame inexistente; 400 id não-uuid', async () => {
    expectError(await postCards(randomUUID(), {}), 404);
    expect((await postCards('nao-e-uuid', {})).statusCode).toBe(400);
  }, T);

  it('409 exam_not_finished: em andamento, pausado e abandonado (nada é criado)', async () => {
    const id = await startExam({ trackId, questionCount: 2, topicIds: [topicId] });
    expectError(await postCards(id, {}), 409, 'exam_not_finished');
    expect((await h.api('POST', `/exams/${id}/pause`)).statusCode).toBe(200);
    expectError(await postCards(id, {}), 409, 'exam_not_finished');
    expect((await h.api('DELETE', `/exams/${id}`)).statusCode).toBe(204);
    expectError(await postCards(id, {}), 409, 'exam_not_finished');
    for (const i of await itemsOf(id)) expect(i.cardId).toBeNull();
    for (const q of qs) expect(await countFront(q.statementMd)).toBe(0);
  }, T);

  it('finalizado por time_up (relógio forçado; GET finaliza) aceita: cards das 2 (1 errada, 1 em branco)', async () => {
    const id = await startExam({ trackId, questionCount: 2, topicIds: [topicId], timeLimitS: 60 });
    const items = await itemsOf(id);
    const q0 = qs.find((q) => q.id === items[0]!.questionId)!;
    await save(id, 0, [wrongOf(q0)[0]!]);
    await shiftClock(id, 0, 60_000 + 8_000);
    const s = await getSession(id);
    expect([s.status, s.finishReason]).toEqual(['finished', 'time_up']);
    const r = await cardsOk(id);
    expect(r.created).toBe(2);
    expect(r.skipped).toEqual([]);
    const byPos = await cardIdByPos(id);
    expect(sorted([...byPos.values()] as string[])).toEqual(sorted(r.cardIds));
  }, T);

  it('expirado e ainda não tocado: o próprio POST finaliza preguiçosamente (time_up) e aceita', async () => {
    const id = await startExam({ trackId, questionCount: 2, topicIds: [topicId], timeLimitS: 60 });
    await shiftClock(id, 0, 60_000 + 8_000);
    const r = await cardsOk(id);
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id } });
    expect([row.status, row.finishReason]).toEqual(['finished', 'time_up']);
    expect(r.created).toBe(2);
  }, T);
});

// ---------- padrão, conteúdo, fila e resultado ----------

describe('POST /exams/:id/cards padrão (sem positions): só os itens não corretos', () => {
  let trackId = '';
  let domainId = '';
  let sc!: Scenario;
  let res!: ExamCardsResult;
  let resultBefore!: ExamResult;
  let attemptsBefore = 0;
  let rowBefore!: Awaited<ReturnType<typeof examRowOf>>;
  let isCorrectBefore: Array<boolean | null> = [];
  const startedAt = Date.now();

  const examRowOf = (id: string) => h.prisma.exam.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    trackId = await fx.mkTrack();
    domainId = await mkDomain(trackId, `Dom-${fx.sfx}`, 100);
    sc = await scenario(trackId, domainId);
    resultBefore = await getResult(sc.id);
    const items = await itemsOf(sc.id);
    isCorrectBefore = items.map((i) => i.isCorrect);
    attemptsBefore = await h.prisma.questionAttempt.count({
      where: { id: { in: items.map((i) => i.id) } },
    });
    rowBefore = await examRowOf(sc.id);
    res = await cardsOk(sc.id);
  }, T);

  it('created = 4 (2 erradas + 1 em branco + 1 multiple parcial); skipped vazio; nenhum card das corretas', async () => {
    expect(res.created).toBe(4);
    expect(res.cardIds).toHaveLength(4);
    expect(res.skipped).toEqual([]);
    for (const q of sc.targets) expect(await countFront(q.statementMd), q.id).toBe(1);
    for (const q of sc.correct) expect(await countFront(q.statementMd), q.id).toBe(0);
  });

  it('cardIds batem com GET /cards/:id e com exam_questions.card_id dos alvos', async () => {
    for (const cid of res.cardIds) await getCard(cid);
    const items = await itemsOf(sc.id);
    const withCard = items.filter((i) => i.cardId !== null);
    expect(sorted(withCard.map((i) => i.position))).toEqual(sc.targetPos);
    expect(sorted(withCard.map((i) => i.cardId!))).toEqual(sorted(res.cardIds));
    for (const p of sc.correctPos) expect(items.find((i) => i.position === p)!.cardId).toBeNull();
  });

  it('conteúdo: basic, front = enunciado + opções na ordem congelada, back = letras na ordem exibida + explicação', async () => {
    const byPos = await cardIdByPos(sc.id);
    for (const q of sc.targets) {
      const pos = sc.p(q);
      const v = await revealed(sc.id, pos);
      const card = await getCard(byPos.get(pos)!);
      expect(card.type).toBe('basic');
      const exp = expectedMd(v);
      expect(card.frontMd, `front ${pos}`).toBe(exp.frontMd);
      expect(card.backMd, `back ${pos}`).toBe(exp.backMd);
      expect(card.frontMd.startsWith(`${q.statementMd}\n\nA) `)).toBe(true);

      // Letras independentes da visão: gabarito original da questão mapeado na ordem congelada.
      const frozen = v.options.map((o) => o.id);
      expect(sorted(frozen)).toEqual(sorted(q.options.map((o) => o.id)));
      const letters = frozen.flatMap((oid, k) => (correctOf(q).includes(oid) ? [letter(k)] : []));
      expect(card.backMd.startsWith(`**Resposta:** ${letters.join(', ')}`)).toBe(true);
      if (q.explanationMd.trim()) {
        expect(card.backMd).toBe(`**Resposta:** ${letters.join(', ')}\n\n${q.explanationMd}`);
      } else {
        expect(card.backMd).toBe(`**Resposta:** ${letters.join(', ')}`);
      }

      expect(card.topicId).toBe(sc.topicId);
      expect(card.noteId).toBeNull();
      expect(card.tags).toContain('simulado');
      expect(card.items).toHaveLength(1);
      expect(card.items[0]!.variant).toBe('fwd');
      expect(card.items[0]!.state).toBe('new');
      const nr = Date.parse(card.items[0]!.nextReview);
      expect(nr).toBeGreaterThanOrEqual(startedAt - 60_000);
      expect(nr).toBeLessThanOrEqual(Date.now() + 60_000);
    }
    // multiple: duas letras separadas por ", " (na ordem exibida).
    const vm = await revealed(sc.id, sc.p(sc.partial));
    const cm = await getCard(byPos.get(sc.p(sc.partial))!);
    expect(cm.backMd).toMatch(/^\*\*Resposta:\*\* [A-E], [A-E](\n|$)/);
    expect(vm.correction.correctOptionIds).toHaveLength(2);
  }, T);

  it('os itens dos cards aparecem em GET /review/queue como new', async () => {
    const byPos = await cardIdByPos(sc.id);
    const cards = await Promise.all(sc.targetPos.map((p) => getCard(byPos.get(p)!)));
    // Só os NOSSOS itens vão para a frente dos novos; limites relativos ao já feito hoje.
    for (const c of cards) {
      await h.prisma.reviewItem.update({
        where: { id: c.items[0]!.id },
        data: { nextReview: ancient() },
      });
    }
    const q1 = await getQueue(1);
    await patchSettings({
      dailyNewLimit: q1.counts.doneNew + 50,
      dailyReviewLimit: q1.counts.doneReview,
    });
    const q = await getQueue(50);
    for (const c of cards) {
      const it0 = q.items.find((i) => i.itemId === c.items[0]!.id);
      expect(it0, `item ${c.id} na fila`).toBeDefined();
      expect(it0).toMatchObject({ cardId: c.id, variant: 'fwd', type: 'basic', state: 'new' });
      expect(it0!.frontMd).toBe(c.frontMd);
    }
  }, T);

  it('GET /result traz cardId nos itens com card (null nos corretos); nota, byDomain e colunas imutáveis', async () => {
    const after = await getResult(sc.id);
    const byPos = new Map(after.items.map((i) => [i.position, i.cardId]));
    for (const p of sc.targetPos) expect(byPos.get(p), `pos ${p}`).not.toBeNull();
    for (const p of sc.correctPos) expect(byPos.get(p), `pos ${p}`).toBeNull();
    expect(sorted(sc.targetPos.map((p) => byPos.get(p)!))).toEqual(sorted(res.cardIds));
    // Cada card corresponde à questão do item.
    for (const it0 of after.items) {
      if (!it0.cardId) continue;
      const q = sc.all.find((x) => x.id === it0.questionId)!;
      expect((await getCard(it0.cardId)).frontMd.startsWith(q.statementMd)).toBe(true);
    }

    expect(after.score).toEqual(resultBefore.score);
    expect(after.byDomain).toEqual(resultBefore.byDomain);
    expect(after.exam).toEqual(resultBefore.exam);
    const strip = (r: ExamResult) => r.items.map((i) => ({ ...i, cardId: null }));
    expect(strip(after)).toEqual(strip(resultBefore));
    expect(resultBefore.items.every((i) => i.cardId === null)).toBe(true);

    // finish idempotente devolve o gravado, já com os cardIds.
    expect(await finish(sc.id)).toEqual(after);

    const row = await examRowOf(sc.id);
    expect([
      row.status,
      row.finishReason,
      row.earnedWeight,
      row.totalWeight,
      row.scorePct,
      row.scoreScaled,
      row.passed,
      row.finishedAt?.getTime(),
    ]).toEqual([
      rowBefore.status,
      rowBefore.finishReason,
      rowBefore.earnedWeight,
      rowBefore.totalWeight,
      rowBefore.scorePct,
      rowBefore.scoreScaled,
      rowBefore.passed,
      rowBefore.finishedAt?.getTime(),
    ]);
    const items = await itemsOf(sc.id);
    expect(items.map((i) => i.isCorrect)).toEqual(isCorrectBefore);
    expect(
      await h.prisma.questionAttempt.count({ where: { id: { in: items.map((i) => i.id) } } }),
    ).toBe(attemptsBefore);
  }, T);

  it('idempotente: 2ª chamada → created 0, os 4 already_created, nenhum card novo', async () => {
    const r2 = await cardsOk(sc.id);
    expect(r2.created).toBe(0);
    expect(r2.cardIds).toEqual([]);
    expect(skippedOf(r2, 'already_created')).toEqual(sc.targetPos);
    expect(r2.skipped).toHaveLength(4);
    for (const q of sc.targets) expect(await countFront(q.statementMd)).toBe(1);
    for (const q of sc.correct) expect(await countFront(q.statementMd)).toBe(0);
    const byPos = await cardIdByPos(sc.id);
    expect(sorted(sc.targetPos.map((p) => byPos.get(p)!))).toEqual(sorted(res.cardIds));
  }, T);
});

// ---------- concorrência e positions ----------

describe('POST /exams/:id/cards: concorrência e positions explícitas', () => {
  let trackId = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
  }, T);

  it('3 chamadas em paralelo → cada card criado UMA vez; soma de created = 4; nunca 5xx', async () => {
    const sc = await scenario(trackId);
    const rs = await Promise.all([postCards(sc.id), postCards(sc.id), postCards(sc.id)]);
    for (const r of rs) expect(r.statusCode, r.body).toBe(200);
    const parsed = rs.map((r) => examCardsResultSchema.parse(r.json()));
    expect(parsed.reduce((s, r) => s + r.created, 0)).toBe(4);
    const all = parsed.flatMap((r) => r.cardIds);
    expect(new Set(all).size).toBe(4);
    expect(all).toHaveLength(4);
    for (const r of parsed) {
      expect(r.cardIds).toHaveLength(r.created);
      // Toda posição-alvo aparece como criada ou already_created em cada chamada.
      const created = 4 - r.skipped.length;
      expect(created).toBe(r.created);
      for (const s of r.skipped) expect(s.reason).toBe('already_created');
    }
    for (const q of sc.targets) expect(await countFront(q.statementMd), q.id).toBe(1);
    for (const q of sc.correct) expect(await countFront(q.statementMd), q.id).toBe(0);
    const byPos = await cardIdByPos(sc.id);
    expect(sorted(sc.targetPos.map((p) => byPos.get(p)!))).toEqual(sorted(all));
  }, T);

  it('positions [a,b] cria 2; a chamada padrão seguinte cria os outros 2 e pula a,b (already_created)', async () => {
    const sc = await scenario(trackId);
    const [a, b, c, d] = sc.targetPos as [number, number, number, number];
    const r1 = await cardsOk(sc.id, { positions: [a, b] });
    expect(r1.created).toBe(2);
    expect(r1.skipped).toEqual([]);
    let byPos = await cardIdByPos(sc.id);
    expect(sorted([byPos.get(a)!, byPos.get(b)!])).toEqual(sorted(r1.cardIds));
    expect(byPos.get(c)).toBeNull();
    expect(byPos.get(d)).toBeNull();

    const r2 = await cardsOk(sc.id);
    expect(r2.created).toBe(2);
    expect(skippedOf(r2, 'already_created')).toEqual(sorted([a, b]));
    expect(r2.skipped).toHaveLength(2);
    byPos = await cardIdByPos(sc.id);
    expect(sorted([byPos.get(c)!, byPos.get(d)!])).toEqual(sorted(r2.cardIds));
    for (const q of sc.targets) expect(await countFront(q.statementMd)).toBe(1);

    // positions explícitas de itens que já têm card → already_created.
    const r3 = await cardsOk(sc.id, { positions: [c] });
    expect(r3.created).toBe(0);
    expect(r3.skipped).toEqual([{ position: c, reason: 'already_created' }]);
  }, T);

  it('positions duplicadas são deduplicadas (1 card por item)', async () => {
    const sc = await scenario(trackId);
    const [a, b] = sc.targetPos as [number, number];
    const r = await cardsOk(sc.id, { positions: [a, a, b, a, b] });
    expect(r.created).toBe(2);
    expect(r.skipped).toEqual([]);
    for (const q of sc.targets) {
      expect(await countFront(q.statementMd)).toBe([a, b].includes(sc.p(q)) ? 1 : 0);
    }
  }, T);

  it('200 posições (repetidas, válidas) é aceito; 201 → 400 (teto do body)', async () => {
    const sc = await scenario(trackId);
    const a = sc.targetPos[0]!;
    expect((await postCards(sc.id, { positions: Array<number>(201).fill(a) })).statusCode).toBe(400);
    expect(await countFront(sc.all.find((q) => sc.p(q) === a)!.statementMd)).toBe(0);
    const r = await cardsOk(sc.id, { positions: Array<number>(200).fill(a) });
    expect(r.created).toBe(1);
  }, T);

  it('posição de item CORRETO → 400 invalid_position e a chamada inteira não cria nada', async () => {
    const sc = await scenario(trackId);
    const res = await postCards(sc.id, { positions: [sc.targetPos[0]!, sc.correctPos[0]!] });
    expectError(res, 400, 'invalid_position');
    expectError(await postCards(sc.id, { positions: [sc.correctPos[1]!] }), 400, 'invalid_position');
    for (const q of sc.all) expect(await countFront(q.statementMd), q.id).toBe(0);
    for (const i of await itemsOf(sc.id)) expect(i.cardId).toBeNull();
    expect((await getResult(sc.id)).items.every((i) => i.cardId === null)).toBe(true);
    // Depois do erro, a chamada válida funciona normalmente.
    expect((await cardsOk(sc.id)).created).toBe(4);
  }, T);

  it('posição fora do intervalo, negativa ou não inteira → 400; nada criado', async () => {
    const sc = await scenario(trackId);
    const a = sc.targetPos[0]!;
    expectError(await postCards(sc.id, { positions: [6] }), 400, 'invalid_position');
    expectError(await postCards(sc.id, { positions: [a, 6] }), 400, 'invalid_position');
    expectError(await postCards(sc.id, { positions: [1_000_000] }), 400, 'invalid_position');
    expectError(await postCards(sc.id, { positions: [-1] }), 400);
    expectError(await postCards(sc.id, { positions: [a, -1] }), 400);
    expectError(await postCards(sc.id, { positions: [1.5] }), 400);
    expectError(await postCards(sc.id, { positions: 'todas' }), 400);
    for (const q of sc.all) expect(await countFront(q.statementMd), q.id).toBe(0);
    for (const i of await itemsOf(sc.id)) expect(i.cardId).toBeNull();
  }, T);
});

// ---------- too_long ----------

describe('POST /exams/:id/cards: front > 20000 → skipped too_long', () => {
  it('limite exato: front de 20000 chars cria; 20001 e ~20035 → too_long, sem card nem card_id; persiste em chamadas seguintes', async () => {
    const trackId = await fx.mkTrack();
    const topicId = await mkTopic(trackId);
    const pad = (len: number): { stmt: string; mark: string } => {
      const mark = `Enunciado ${marker()} `;
      return { stmt: mark + 'x'.repeat(len - mark.length), mark };
    };
    // 2 opções "opção 1"/"opção 2": front = L + 2 + "A) opção 1" (10) + "\n" + "B) opção 2" (10) = L + 23.
    const fit = pad(19_977);
    const over = pad(19_978);
    // ~19.990 com 4 opções: front ≈ 19.990 + 2 + 4·10 + 3.
    const big = pad(19_990);
    expect(fit.stmt).toHaveLength(19_977);
    const qFit = await qSingle(topicId, { statementMd: fit.stmt, options: opts(2, [1]) });
    const qOver = await qSingle(topicId, { statementMd: over.stmt, options: opts(2, [1]) });
    const qBig = await qSingle(topicId, { statementMd: big.stmt, explanationMd: '' });
    const qWrong = await qSingle(topicId);
    const qOk = await qSingle(topicId);
    const id = await startExam({ trackId, questionCount: 5, topicIds: [topicId] });
    const pos = await posOf(id);
    const p = (q: QuestionDetail): number => pos.get(q.id)!;
    await save(id, p(qWrong), [wrongOf(qWrong)[0]!]);
    await save(id, p(qOk), correctOf(qOk));
    await save(id, p(qOver), [wrongOf(qOver)[0]!]);
    // qFit e qBig ficam em branco.
    await finish(id);

    const r1 = await cardsOk(id);
    expect(r1.created).toBe(2); // qFit e qWrong
    expect(skippedOf(r1, 'too_long')).toEqual(sorted([p(qOver), p(qBig)]));
    expect(r1.skipped).toHaveLength(2);
    expect(await countFront(fit.mark)).toBe(1);
    expect(await countFront(qWrong.statementMd)).toBe(1);
    expect(await countFront(over.mark)).toBe(0);
    expect(await countFront(big.mark)).toBe(0);
    expect(await countFront(qOk.statementMd)).toBe(0);

    const items = await itemsOf(id);
    const row = (q: QuestionDetail) => items.find((i) => i.position === p(q))!;
    expect(row(qOver).cardId).toBeNull();
    expect(row(qBig).cardId).toBeNull();
    expect(row(qFit).cardId).not.toBeNull();
    const fitCard = await getCard(row(qFit).cardId!);
    expect(fitCard.frontMd).toHaveLength(20_000);
    expect(fitCard.frontMd).toBe(expectedMd(await revealed(id, p(qFit))).frontMd);

    const res = await getResult(id);
    expect(res.items.find((i) => i.position === p(qOver))!.cardId).toBeNull();
    expect(res.items.find((i) => i.position === p(qBig))!.cardId).toBeNull();

    // Chamada seguinte: too_long continua too_long (não vira already_created).
    const r2 = await cardsOk(id);
    expect(r2.created).toBe(0);
    expect(skippedOf(r2, 'too_long')).toEqual(sorted([p(qOver), p(qBig)]));
    expect(skippedOf(r2, 'already_created')).toEqual(sorted([p(qFit), p(qWrong)]));
    expect(r2.skipped).toHaveLength(4);

    // positions explícitas de um item too_long: 200 com skipped, não 400.
    const r3 = await cardsOk(id, { positions: [p(qBig)] });
    expect(r3).toEqual({ created: 0, skipped: [{ position: p(qBig), reason: 'too_long' }], cardIds: [] });
    expect(await countFront(big.mark)).toBe(0);
    expect((await itemsOf(id)).find((i) => i.position === p(qBig))!.cardId).toBeNull();
  }, T);
});

// ---------- questão editada / deletada depois do simulado ----------

describe('POST /exams/:id/cards com questão editada e deletada depois do simulado', () => {
  it('card gerado com texto AO VIVO e resposta do SNAPSHOT (letras corretas da época)', async () => {
    const trackId = await fx.mkTrack();
    const topicId = await mkTopic(trackId);
    const qEd = await qSingle(topicId, { options: opts(4, [0]) });
    const qDel = await qSingle(topicId, { options: opts(4, [2]) });
    const qOk = await qSingle(topicId);
    const id = await startExam({ trackId, questionCount: 3, topicIds: [topicId] });
    const pos = await posOf(id);
    const p = (q: QuestionDetail): number => pos.get(q.id)!;
    await save(id, p(qEd), [qEd.options[1]!.id]); // errada na época
    await save(id, p(qDel), [qDel.options[0]!.id]); // errada
    await save(id, p(qOk), correctOf(qOk));
    await finish(id);
    const frozenEd = (await revealed(id, p(qEd))).options.map((o) => o.id);
    const frozenDel = (await revealed(id, p(qDel))).options.map((o) => o.id);

    const newStmt = `${qEd.statementMd} editado`;
    const newExpl = `Explicação nova ${randomUUID()}`;
    const pr = await h.api('PATCH', `/questions/${qEd.id}`, {
      statementMd: newStmt,
      explanationMd: newExpl,
      options: [
        { id: qEd.options[0]!.id, textMd: 'opção 1 editada', isCorrect: false },
        { id: qEd.options[1]!.id, textMd: qEd.options[1]!.textMd, isCorrect: true },
        { id: qEd.options[2]!.id, textMd: qEd.options[2]!.textMd, isCorrect: false },
        { id: qEd.options[3]!.id, textMd: qEd.options[3]!.textMd, isCorrect: false },
      ],
    });
    expect(pr.statusCode, pr.body).toBe(200);
    expect((await h.api('DELETE', `/questions/${qDel.id}`)).statusCode).toBe(204);

    const r = await cardsOk(id);
    expect(r.created).toBe(2);
    expect(r.skipped).toEqual([]);
    const byPos = await cardIdByPos(id);

    const cEd = await getCard(byPos.get(p(qEd))!);
    const vEd = await revealed(id, p(qEd));
    expect(vEd.options.map((o) => o.id)).toEqual(frozenEd);
    expect(cEd.frontMd.startsWith(`${newStmt}\n\n`)).toBe(true);
    expect(cEd.frontMd).toContain(`${letter(frozenEd.indexOf(qEd.options[0]!.id))}) opção 1 editada`);
    // Gabarito da época: opção 0 (não a 1, que virou correta no PATCH).
    const oldLetter = letter(frozenEd.indexOf(qEd.options[0]!.id));
    expect(cEd.backMd.startsWith(`**Resposta:** ${oldLetter}`)).toBe(true);
    expect(cEd.backMd).not.toMatch(new RegExp(`^\\*\\*Resposta:\\*\\* .*${letter(frozenEd.indexOf(qEd.options[1]!.id))}`));
    expect(cEd).toMatchObject(expectedMd(vEd));
    expect(cEd.backMd).toContain(vEd.correction.explanationMd);
    expect(cEd.topicId).toBe(topicId);

    const cDel = await getCard(byPos.get(p(qDel))!);
    const vDel = await revealed(id, p(qDel));
    expect(vDel.deleted).toBe(true);
    expect(cDel.frontMd.startsWith(`${qDel.statementMd}\n\n`)).toBe(true);
    const delLetter = letter(frozenDel.indexOf(qDel.options[2]!.id));
    expect(cDel.backMd).toBe(`**Resposta:** ${delLetter}\n\n${qDel.explanationMd}`);
    expect(cDel).toMatchObject(expectedMd(vDel));
    expect(cDel.type).toBe('basic');
    expect(cDel.tags).toContain('simulado');
    expect(cDel.items.map((i) => [i.variant, i.state])).toEqual([['fwd', 'new']]);

    expect(byPos.get(p(qOk))).toBeNull();
  }, T);
});

// ---------- não regressão do POST /cards (extração insertCardTx) ----------

describe('POST /cards normal continua igual (insertCardTx extraído)', () => {
  it('basic → 201, 1 item fwd new, tags e topicId do payload', async () => {
    const trackId = await fx.mkTrack();
    const topicId = await mkTopic(trackId);
    const tag = fx.tag('avulso');
    const front = `frente avulsa ${marker()}`;
    const res = await fx.postCard({ type: 'basic', frontMd: front, backMd: 'verso', tags: [tag], topicId });
    expect(res.statusCode, res.body).toBe(201);
    const c = await getCard((res.json() as { id: string }).id);
    expect(c).toMatchObject({ type: 'basic', frontMd: front, backMd: 'verso', topicId, noteId: null });
    expect(c.tags).toEqual([tag]);
    expect(c.tags).not.toContain('simulado');
    expect(c.items.map((i) => [i.variant, i.state])).toEqual([['fwd', 'new']]);
  }, T);

  it('reversible → 201, itens fwd e rev new', async () => {
    const c = await fx.createCard({ type: 'reversible', backMd: 'verso' });
    expect(sorted(c.items.map((i) => i.variant))).toEqual(['fwd', 'rev']);
    for (const i of c.items) expect(i.state).toBe('new');
  }, T);
});

// ---------- DELETE /tracks depois ----------

describe('DELETE /tracks com cards gerados do simulado', () => {
  it('204; exame e itens somem em cascata; os CARDS permanecem', async () => {
    const trackId = await fx.mkTrack();
    const sc = await scenario(trackId);
    const r = await cardsOk(sc.id);
    expect(r.created).toBe(4);
    const before = await Promise.all(r.cardIds.map((c) => getCard(c)));

    const del = await h.api('DELETE', `/tracks/${trackId}`);
    expect(del.statusCode, del.body).toBe(204);
    expect(await h.prisma.exam.count({ where: { id: sc.id } })).toBe(0);
    expect(await h.prisma.examQuestion.count({ where: { examId: sc.id } })).toBe(0);
    expect((await h.api('GET', `/exams/${sc.id}`)).statusCode).toBe(404);
    expect((await h.api('POST', `/exams/${sc.id}/cards`, {})).statusCode).toBe(404);

    for (const b of before) {
      const c = await getCard(b.id);
      expect(c.frontMd).toBe(b.frontMd);
      expect(c.backMd).toBe(b.backMd);
      expect(c.tags).toContain('simulado');
      expect(c.items.map((i) => i.id)).toEqual(b.items.map((i) => i.id));
    }
  }, T);
});

// ---------- helpers de fila/settings (settings restauradas no afterAll) ----------

async function getQueue(limit: number): Promise<QueueResponse> {
  const res = await h.api('GET', `/review/queue?limit=${limit}`);
  expect(res.statusCode, res.body).toBe(200);
  return queueResponseSchema.parse(res.json());
}

async function patchSettings(body: Partial<Settings>): Promise<void> {
  const res = await h.api('PATCH', '/settings', body);
  expect(res.statusCode, res.body).toBe(200);
}
