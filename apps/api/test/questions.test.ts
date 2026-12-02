import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  attemptResultSchema,
  attemptsPageSchema,
  localDayKey,
  questionDetailSchema,
  questionPracticeSchema,
  questionSummarySchema,
} from '@cortex/shared';
import type {
  AttemptEntry,
  AttemptResult,
  QuestionDetail,
  QuestionPractice,
  QuestionSummary,
  Settings,
} from '@cortex/shared';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, dayKeyOf, qs, readSettings, snapshotSettings } from './helpers/fixtures.js';

// Contrato: docs/adr/0003-mvp2.md (Regras de negócio, Modelo de dados, API → CRUD / Prática e tentativas).
// Banco de dev com dados reais: tudo que é criado carrega fx.sfx (no enunciado ou na fonte) e só
// as NOSSAS questões/tentativas são apagadas no afterAll. Nenhuma asserção depende de contagem global.
let h: Harness;
const fx = new Fixtures(() => h);
const tag = (b: string): string => fx.tag(b);
const questionIds = new Set<string>();
let restoreSettings: () => Promise<void> = async () => {};

// Taxonomia de apoio: T(P > C), T2(X).
let trackT = '';
let trackT2 = '';
let topicP = '';
let topicC = '';
let topicX = '';

beforeAll(async () => {
  h = await setupHarness();
  restoreSettings = await snapshotSettings(h);
  trackT = await fx.mkTrack();
  trackT2 = await fx.mkTrack();
  topicP = await fx.mkTopic(trackT);
  topicC = await fx.mkTopic(trackT, topicP);
  topicX = await fx.mkTopic(trackT2);
});

afterAll(async () => {
  if (!h) return;
  await restoreSettings();
  const { prisma } = h;
  const stray = await prisma.question.findMany({
    where: { OR: [{ statementMd: { contains: fx.sfx } }, { source: { contains: fx.sfx } }] },
    select: { id: true },
  });
  for (const s of stray) questionIds.add(s.id);
  const all = [...questionIds];
  for (let i = 0; i < all.length; i += 500) {
    const ids = all.slice(i, i + 500);
    // question_attempts.question_id é NoAction: sai antes das questões.
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  await fx.cleanup();
  await h.close();
});

// ---------- helpers ----------

type Body = Record<string, unknown>;

const marker = (): string => `${fx.sfx} ${randomUUID()}`;
const stmt = (extra = ''): string => `Enunciado ${marker()} ${extra}`.trim();
const sorted = (a: readonly string[]): string[] => [...a].sort();
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const opts = (n: number, correct: number[]): Array<{ textMd: string; isCorrect: boolean }> =>
  Array.from({ length: n }, (_, i) => ({
    textMd: `opção ${i + 1}`,
    isCorrect: correct.includes(i),
  }));

const singleBody = (extra: Body = {}): Body => ({
  type: 'single',
  statementMd: stmt(),
  options: opts(4, [1]),
  ...extra,
});
const multipleBody = (extra: Body = {}): Body => ({
  type: 'multiple',
  statementMd: stmt(),
  options: opts(4, [0, 2]),
  ...extra,
});
const tfBody = (correctAnswer: boolean, extra: Body = {}): Body => ({
  type: 'true_false',
  statementMd: stmt(),
  correctAnswer,
  ...extra,
});
const essayBody = (extra: Body = {}): Body => ({
  type: 'essay',
  statementMd: stmt(),
  answerMd: `gabarito ${randomUUID()}`,
  ...extra,
});

async function postQ(payload: Body): Promise<LightMyRequestResponse> {
  const res = await h.api('POST', '/questions', payload);
  if (res.statusCode === 201) {
    const id = (res.json() as { id?: unknown }).id;
    if (typeof id === 'string') questionIds.add(id);
  }
  return res;
}

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await postQ(payload);
  expect(res.statusCode, res.body).toBe(201);
  return questionDetailSchema.parse(res.json());
}

async function getQ(id: string): Promise<QuestionDetail> {
  const res = await h.api('GET', `/questions/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return questionDetailSchema.parse(res.json());
}

async function patchQ(id: string, body: Body): Promise<QuestionDetail> {
  const res = await h.api('PATCH', `/questions/${id}`, body);
  expect(res.statusCode, res.body).toBe(200);
  return questionDetailSchema.parse(res.json());
}

async function practice(id: string): Promise<{ p: QuestionPractice; raw: Body }> {
  const res = await h.api('GET', `/questions/${id}/practice`);
  expect(res.statusCode, res.body).toBe(200);
  const raw = res.json() as Body;
  return { p: questionPracticeSchema.parse(raw), raw };
}

interface ListPage {
  items: QuestionSummary[];
  raw: Body[];
  page: number;
  pageSize: number;
  total: number;
}

async function listQ(params: Record<string, string | number | undefined>): Promise<ListPage> {
  const res = await h.api('GET', `/questions${qs(params)}`);
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as { items: Body[]; page: number; pageSize: number; total: number };
  return {
    items: body.items.map((i) => questionSummarySchema.parse(i)),
    raw: body.items,
    page: body.page,
    pageSize: body.pageSize,
    total: body.total,
  };
}
const idsOf = (p: ListPage): string[] => p.items.map((i) => i.id);

interface AttemptBody {
  attemptId?: string;
  version?: number;
  selectedOptionIds?: string[];
  textAnswer?: string;
  selfAssessment?: boolean;
  responseMs?: number;
}

function attemptRaw(qid: string, body: AttemptBody | Body): Promise<LightMyRequestResponse> {
  return h.api('POST', `/questions/${qid}/attempts`, body);
}

async function attempt(
  q: { id: string; version: number },
  body: AttemptBody,
): Promise<AttemptResult> {
  const res = await attemptRaw(q.id, {
    attemptId: randomUUID(),
    version: q.version,
    responseMs: 1000,
    ...body,
  });
  expect(res.statusCode, res.body).toBe(201);
  return attemptResultSchema.parse(res.json());
}

async function history(
  qid: string,
  params: Record<string, string | number | undefined> = {},
): Promise<{ items: AttemptEntry[]; page: number; pageSize: number; total: number }> {
  const res = await h.api('GET', `/questions/${qid}/attempts${qs(params)}`);
  expect(res.statusCode, res.body).toBe(200);
  return attemptsPageSchema.parse(res.json());
}

const correctIds = (q: QuestionDetail): string[] =>
  q.options.filter((o) => o.isCorrect).map((o) => o.id);
const wrongIds = (q: QuestionDetail): string[] =>
  q.options.filter((o) => !o.isCorrect).map((o) => o.id);

/** Código do erro: AppError → {error: code}; refinement Zod → código na mensagem. */
function expectError(res: LightMyRequestResponse, status: number, code?: string): void {
  expect(res.statusCode, res.body).toBe(status);
  if (code) expect(res.body).toContain(code);
}

async function countMarked(m: string): Promise<number> {
  return h.prisma.question.count({
    where: { OR: [{ statementMd: { contains: m } }, { source: m }] },
  });
}

// ---------- 401 ----------

describe('401 sem cookie (questions)', () => {
  const id = randomUUID();
  it.each([
    ['GET', '/questions', undefined],
    ['GET', `/questions/${id}`, undefined],
    ['POST', '/questions', { type: 'essay', statementMd: `${fx.sfx} anon`, answerMd: 'y' }],
    ['PATCH', `/questions/${id}`, { weight: 2 }],
    ['DELETE', `/questions/${id}`, undefined],
    ['GET', `/questions/${id}/practice`, undefined],
    ['POST', `/questions/${id}/attempts`, { attemptId: randomUUID(), version: 1, responseMs: 1 }],
    ['GET', `/questions/${id}/attempts`, undefined],
  ] as const)('%s %s', async (method, url, payload) => {
    const res = await h.anon(method, url, payload);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('GET /questions/:id sem cookie não vaza o conteúdo', async () => {
    const secret = `segredo-${randomUUID()}`;
    const q = await createQ(singleBody({ statementMd: stmt(secret) }));
    const res = await h.anon('GET', `/questions/${q.id}`);
    expect(res.statusCode).toBe(401);
    expect(res.body).not.toContain(secret);
  });

  it('POST /questions sem cookie não cria', async () => {
    const m = marker();
    const res = await h.anon('POST', '/questions', singleBody({ source: m }));
    expect(res.statusCode).toBe(401);
    expect(await countMarked(m)).toBe(0);
  });

  it('POST /:id/attempts sem cookie não grava tentativa', async () => {
    const q = await createQ(singleBody());
    const attemptId = randomUUID();
    const res = await h.anon('POST', `/questions/${q.id}/attempts`, {
      attemptId,
      version: 1,
      selectedOptionIds: correctIds(q),
      responseMs: 10,
    });
    expect(res.statusCode).toBe(401);
    expect(await h.prisma.questionAttempt.count({ where: { id: attemptId } })).toBe(0);
  });
});

// ---------- POST / GET detalhe ----------

describe('POST /questions: tipos', () => {
  it('single: 4 opções, 1 correta; detalhe completo, opções por position, tags normalizadas, datas ISO', async () => {
    const note = await fx.createNote();
    const statementMd = `# Pergunta ${marker()}\n\nQual é **a** certa?`;
    const options = [
      { textMd: 'alfa', isCorrect: false },
      { textMd: 'beta', isCorrect: true },
      { textMd: 'gama', isCorrect: false },
      { textMd: 'delta', isCorrect: false },
    ];
    const res = await postQ({
      type: 'single',
      statementMd,
      explanationMd: 'porque sim',
      options,
      difficulty: 'hard',
      weight: 7,
      topicId: topicC,
      noteId: note.id,
      source: 'Banca X',
      year: 2024,
      tags: [` ${tag('Alg').toUpperCase()} `, tag('alg'), tag('so')],
    });
    expect(res.statusCode, res.body).toBe(201);
    const created = questionDetailSchema.parse(res.json());
    const q = await getQ(created.id);
    expect(q).toEqual(created);
    expect(q.type).toBe('single');
    expect(q.statementMd).toBe(statementMd);
    expect(q.explanationMd).toBe('porque sim');
    expect(q.answerMd).toBeNull();
    expect(q.version).toBe(1);
    expect(q.difficulty).toBe('hard');
    expect(q.weight).toBe(7);
    expect(q.topicId).toBe(topicC);
    expect(q.noteId).toBe(note.id);
    expect(q.source).toBe('Banca X');
    expect(q.year).toBe(2024);
    expect(sorted(q.tags)).toEqual(sorted([tag('alg'), tag('so')]));
    expect(q.options.map((o) => o.textMd)).toEqual(['alfa', 'beta', 'gama', 'delta']);
    expect(q.options.map((o) => o.isCorrect)).toEqual([false, true, false, false]);
    const pos = q.options.map((o) => o.position);
    for (let i = 1; i < pos.length; i++) expect(pos[i]!).toBeGreaterThan(pos[i - 1]!);
    expect(new Set(q.options.map((o) => o.id)).size).toBe(4);
    expect(q.stats).toEqual({ attempts: 0, correct: 0, lastAttemptAt: null });
    expectIso(q.createdAt);
    expectIso(q.updatedAt);
    expect(q.preview.length).toBeLessThanOrEqual(200);
    expect(q.preview).not.toContain('**');
  });

  it('defaults: explanationMd "", difficulty medium, weight 1, topic/note/source/year null, tags []', async () => {
    const q = await createQ(singleBody());
    expect(q.explanationMd).toBe('');
    expect(q.difficulty).toBe('medium');
    expect(q.weight).toBe(1);
    expect(q.topicId).toBeNull();
    expect(q.noteId).toBeNull();
    expect(q.source).toBeNull();
    expect(q.year).toBeNull();
    expect(q.tags).toEqual([]);
  });

  it('multiple: 4 opções, 2 corretas', async () => {
    const q = await createQ(multipleBody());
    expect(q.type).toBe('multiple');
    expect(q.options).toHaveLength(4);
    expect(q.options.map((o) => o.isCorrect)).toEqual([true, false, true, false]);
    expect(q.answerMd).toBeNull();
    expect(q.version).toBe(1);
  });

  it.each([true, false])(
    'true_false correctAnswer=%s → Verdadeiro (pos 0) / Falso (pos 1), a correta certa',
    async (ans) => {
      const q = await createQ(tfBody(ans));
      expect(q.type).toBe('true_false');
      expect(q.options).toHaveLength(2);
      expect(q.options.map((o) => [o.position, o.textMd, o.isCorrect])).toEqual([
        [0, 'Verdadeiro', ans],
        [1, 'Falso', !ans],
      ]);
      expect(q.answerMd).toBeNull();
    },
  );

  it('essay: answerMd gravado, sem opções', async () => {
    const answerMd = `modelo ${randomUUID()}`;
    const q = await createQ(essayBody({ answerMd }));
    expect(q.type).toBe('essay');
    expect(q.answerMd).toBe(answerMd);
    expect(q.options).toEqual([]);
    expect(await h.prisma.questionOption.count({ where: { questionId: q.id } })).toBe(0);
  });

  it('limites aceitos: 10 opções de 4000 chars, enunciado de 20000, weight 1/100, year 1900/2100', async () => {
    const m = marker();
    const statementMd = (m + ' ').padEnd(20_000, 'x');
    const options = Array.from({ length: 10 }, (_, i) => ({
      textMd: String(i).padEnd(4000, 'y'),
      isCorrect: i === 9,
    }));
    const a = await createQ({ type: 'single', statementMd, options, weight: 100, year: 2100 });
    expect(a.statementMd).toBe(statementMd);
    expect(a.options).toHaveLength(10);
    expect(a.options[9]!.textMd).toHaveLength(4000);
    expect(a.weight).toBe(100);
    expect(a.year).toBe(2100);
    const b = await createQ(singleBody({ weight: 1, year: 1900, options: opts(2, [0]) }));
    expect(b.weight).toBe(1);
    expect(b.year).toBe(1900);
    // multiple com n−1 corretas (limite superior) e 2 corretas em 3 opções.
    const c = await createQ(multipleBody({ options: opts(3, [0, 1]) }));
    expect(c.options.filter((o) => o.isCorrect)).toHaveLength(2);
  });
});

describe('POST /questions: 400 e nada criado', () => {
  const longStmt = (m: string): string => `${m} `.padEnd(20_001, 'x');
  const cases: Array<[string, (m: string) => Body, string?]> = [
    [
      'single com 0 corretas',
      (m) => singleBody({ source: m, options: opts(4, []) }),
      'invalid_options',
    ],
    [
      'single com 2 corretas',
      (m) => singleBody({ source: m, options: opts(4, [0, 1]) }),
      'invalid_options',
    ],
    [
      'multiple com 1 correta',
      (m) => multipleBody({ source: m, options: opts(4, [0]) }),
      'invalid_options',
    ],
    [
      'multiple com todas corretas',
      (m) => multipleBody({ source: m, options: opts(4, [0, 1, 2, 3]) }),
      'invalid_options',
    ],
    [
      'single com 1 opção',
      (m) => singleBody({ source: m, options: [{ textMd: 'a', isCorrect: true }] }),
    ],
    ['single com 11 opções', (m) => singleBody({ source: m, options: opts(11, [0]) })],
    ['multiple com 11 opções', (m) => multipleBody({ source: m, options: opts(11, [0, 1]) })],
    [
      'opção vazia',
      (m) =>
        singleBody({
          source: m,
          options: [
            { textMd: '', isCorrect: true },
            { textMd: 'b', isCorrect: false },
          ],
        }),
    ],
    [
      'opção > 4000',
      (m) =>
        singleBody({
          source: m,
          options: [
            { textMd: 'a'.repeat(4001), isCorrect: true },
            { textMd: 'b', isCorrect: false },
          ],
        }),
    ],
    ['enunciado vazio', (m) => singleBody({ source: m, statementMd: '' })],
    ['enunciado > 20000', (m) => singleBody({ statementMd: longStmt(m) })],
    ['explanationMd > 20000', (m) => singleBody({ source: m, explanationMd: 'e'.repeat(20_001) })],
    ['weight 0', (m) => singleBody({ source: m, weight: 0 })],
    ['weight 101', (m) => singleBody({ source: m, weight: 101 })],
    ['weight não inteiro', (m) => singleBody({ source: m, weight: 1.5 })],
    ['year 1899', (m) => singleBody({ source: m, year: 1899 })],
    ['year 2101', (m) => singleBody({ source: m, year: 2101 })],
    ['difficulty inválida', (m) => singleBody({ source: m, difficulty: 'insane' })],
    ['source > 200', (m) => singleBody({ statementMd: stmt(m), source: 's'.repeat(201) })],
    ['essay sem answerMd', (m) => ({ type: 'essay', statementMd: stmt(), source: m })],
    ['essay com answerMd vazio', (m) => essayBody({ source: m, answerMd: '' })],
    [
      'true_false sem correctAnswer',
      (m) => ({ type: 'true_false', statementMd: stmt(), source: m }),
    ],
    [
      'true_false com correctAnswer string',
      (m) => tfBody(true, { source: m, correctAnswer: 'true' }),
    ],
    ['single sem options', (m) => ({ type: 'single', statementMd: stmt(), source: m })],
    [
      '21 tags',
      (m) =>
        singleBody({ source: m, tags: Array.from({ length: 21 }, (_, i) => `${fx.sfx}t${i}`) }),
    ],
    ['type desconhecido', (m) => ({ ...singleBody({ source: m }), type: 'matching' })],
    [
      'sem type',
      (m) => {
        const b = singleBody({ source: m });
        delete b.type;
        return b;
      },
    ],
    ['topicId malformado', (m) => singleBody({ source: m, topicId: 'abc' })],
  ];

  it.each(cases)('%s → 400', async (_name, build, code) => {
    const m = marker();
    const res = await postQ(build(m));
    expectError(res, 400, code);
    expect(await countMarked(m)).toBe(0);
  });

  it('noteId inexistente → 400 invalid_note e nada criado', async () => {
    const m = marker();
    const res = await postQ(singleBody({ source: m, noteId: randomUUID() }));
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_note' });
    expect(await countMarked(m)).toBe(0);
  });

  it('topicId inexistente → 400 invalid_topic e nada criado', async () => {
    const m = marker();
    const res = await postQ(essayBody({ source: m, topicId: randomUUID() }));
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_topic' });
    expect(await countMarked(m)).toBe(0);
  });

  it('nota deletada (soft) → 400 invalid_note', async () => {
    const note = await fx.createNote();
    expect((await h.api('DELETE', `/notes/${note.id}`)).statusCode).toBe(204);
    const m = marker();
    const res = await postQ(singleBody({ source: m, noteId: note.id }));
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_note' });
    expect(await countMarked(m)).toBe(0);
  });
});

describe('GET /questions/:id', () => {
  it('inexistente → 404 not_found; id malformado → 4xx (não 5xx)', async () => {
    const r = await h.api('GET', `/questions/${randomUUID()}`);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
    const bad = await h.api('GET', '/questions/abc');
    expect(bad.statusCode).toBeGreaterThanOrEqual(400);
    expect(bad.statusCode).toBeLessThan(500);
  });
});

// ---------- Lista ----------

describe('GET /questions: lista, paginação e filtros', () => {
  const fTag = (): string => tag('filtro');
  let qSingleC: QuestionDetail;
  let qMultP: QuestionDetail;
  let qTfX: QuestionDetail;
  let qEssayNote: QuestionDetail;
  let noteId = '';

  beforeAll(async () => {
    noteId = (await fx.createNote()).id;
    qSingleC = await createQ(
      singleBody({ topicId: topicC, difficulty: 'easy', tags: [fTag(), tag('so-c')] }),
    );
    qMultP = await createQ(multipleBody({ topicId: topicP, difficulty: 'hard', tags: [fTag()] }));
    qTfX = await createQ(tfBody(true, { topicId: topicX, tags: [fTag()] }));
    qEssayNote = await createQ(essayBody({ noteId, tags: [fTag()] }));
  });

  it('itens no shape QuestionSummary, sem *_md nem options', async () => {
    const p = await listQ({ tag: fTag(), pageSize: 100 });
    expect(sorted(idsOf(p))).toEqual(sorted([qSingleC.id, qMultP.id, qTfX.id, qEssayNote.id]));
    expect(p.total).toBe(4);
    for (const raw of p.raw) {
      for (const k of ['statementMd', 'explanationMd', 'answerMd', 'options', 'version']) {
        expect(raw, k).not.toHaveProperty(k);
      }
    }
    const s = p.items.find((i) => i.id === qSingleC.id)!;
    expect(s.type).toBe('single');
    expect(s.topicId).toBe(topicC);
    expect(s.difficulty).toBe('easy');
    expect(sorted(s.tags)).toEqual(sorted([fTag(), tag('so-c')]));
    expect(s.stats).toEqual({ attempts: 0, correct: 0, lastAttemptAt: null });
  });

  it('ordem createdAt desc, id asc', async () => {
    const p = await listQ({ tag: fTag(), pageSize: 100 });
    for (let i = 1; i < p.items.length; i++) {
      const a = p.items[i - 1]!;
      const b = p.items[i]!;
      // O desempate por id usa a ordem de uniqueidentifier do SQL Server (≠ ordem de string): não comparado aqui.
      expect(Date.parse(a.createdAt)).toBeGreaterThanOrEqual(Date.parse(b.createdAt));
    }
    // Criadas em sequência: a última criada vem antes da primeira.
    const ids = idsOf(p);
    expect(ids.indexOf(qEssayNote.id)).toBeLessThan(ids.indexOf(qSingleC.id));
  });

  it('pageSize=1 percorre sem repetir, total coerente; página além do fim vem vazia', async () => {
    const seen: string[] = [];
    for (let page = 1; page <= 4; page++) {
      const p = await listQ({ tag: fTag(), pageSize: 1, page });
      expect(p.page).toBe(page);
      expect(p.pageSize).toBe(1);
      expect(p.total).toBe(4);
      expect(p.items).toHaveLength(1);
      seen.push(p.items[0]!.id);
    }
    expect(new Set(seen).size).toBe(4);
    const after = await listQ({ tag: fTag(), pageSize: 1, page: 5 });
    expect(after.items).toEqual([]);
    expect(after.total).toBe(4);
  });

  it.each([
    ['page=10001', 'page=10001'],
    ['page=0', 'page=0'],
    ['pageSize=101', 'pageSize=101'],
    ['pageSize=0', 'pageSize=0'],
    ['type inválido', 'type=matching'],
    ['difficulty inválida', 'difficulty=insane'],
    ['topicId malformado', 'topicId=abc'],
    ['trackId malformado', 'trackId=abc'],
    ['noteId malformado', 'noteId=abc'],
  ])('%s → 400', async (_n, query) => {
    const res = await h.api('GET', `/questions?${query}`);
    expect(res.statusCode, res.body).toBe(400);
  });

  it('filtro tag (sem diferenciar caixa) só traz as marcadas', async () => {
    const p = await listQ({ tag: tag('SO-C').toUpperCase(), pageSize: 100 });
    expect(idsOf(p)).toEqual([qSingleC.id]);
  });

  it('filtro type', async () => {
    expect(idsOf(await listQ({ tag: fTag(), type: 'multiple', pageSize: 100 }))).toEqual([
      qMultP.id,
    ]);
    expect(idsOf(await listQ({ tag: fTag(), type: 'true_false', pageSize: 100 }))).toEqual([
      qTfX.id,
    ]);
    expect(idsOf(await listQ({ tag: fTag(), type: 'essay', pageSize: 100 }))).toEqual([
      qEssayNote.id,
    ]);
    expect(idsOf(await listQ({ tag: fTag(), type: 'single', pageSize: 100 }))).toEqual([
      qSingleC.id,
    ]);
  });

  it('filtro difficulty', async () => {
    expect(idsOf(await listQ({ tag: fTag(), difficulty: 'hard', pageSize: 100 }))).toEqual([
      qMultP.id,
    ]);
    expect(idsOf(await listQ({ tag: fTag(), difficulty: 'easy', pageSize: 100 }))).toEqual([
      qSingleC.id,
    ]);
    expect(
      sorted(idsOf(await listQ({ tag: fTag(), difficulty: 'medium', pageSize: 100 }))),
    ).toEqual(sorted([qTfX.id, qEssayNote.id]));
  });

  it('filtro noteId', async () => {
    expect(idsOf(await listQ({ noteId, pageSize: 100 }))).toEqual([qEssayNote.id]);
  });

  // Outros testes do arquivo também criam questões nestes temas: afirma inclusão/exclusão, não igualdade.
  it('filtro topicId inclui a subárvore; pelo subtema não inclui o pai', async () => {
    const inP = idsOf(await listQ({ topicId: topicP, pageSize: 100 }));
    expect(inP).toEqual(expect.arrayContaining([qSingleC.id, qMultP.id]));
    expect(inP).not.toContain(qTfX.id);
    const inC = idsOf(await listQ({ topicId: topicC, pageSize: 100 }));
    expect(inC).toContain(qSingleC.id);
    expect(inC).not.toContain(qMultP.id);
    expect(inC).not.toContain(qTfX.id);
    const inX = idsOf(await listQ({ topicId: topicX, pageSize: 100 }));
    expect(inX).toContain(qTfX.id);
    expect(inX).not.toContain(qSingleC.id);
    expect(inX).not.toContain(qMultP.id);
  });

  it('filtro trackId', async () => {
    const inT = idsOf(await listQ({ trackId: trackT, pageSize: 100 }));
    expect(inT).toEqual(expect.arrayContaining([qSingleC.id, qMultP.id]));
    expect(inT).not.toContain(qTfX.id);
    const inT2 = idsOf(await listQ({ trackId: trackT2, pageSize: 100 }));
    expect(inT2).toContain(qTfX.id);
    expect(inT2).not.toContain(qSingleC.id);
    expect(inT2).not.toContain(qMultP.id);
  });

  it('filtros combinados são AND', async () => {
    const singleInT = idsOf(await listQ({ trackId: trackT, type: 'single', pageSize: 100 }));
    expect(singleInT).toContain(qSingleC.id);
    expect(singleInT).not.toContain(qMultP.id);
    expect(singleInT).not.toContain(qTfX.id);
    const multInC = idsOf(await listQ({ topicId: topicC, type: 'multiple', pageSize: 100 }));
    expect(multInC).not.toContain(qSingleC.id);
    expect(multInC).not.toContain(qMultP.id);
  });

  it('stats {attempts, correct, lastAttemptAt} depois de tentativas; outras questões não contaminam', async () => {
    const t = tag('stats');
    const q = await createQ(singleBody({ tags: [t] }));
    const other = await createQ(singleBody({ tags: [t] }));
    const r1 = await attempt(q, { selectedOptionIds: correctIds(q) });
    await pause(5);
    const r2 = await attempt(q, { selectedOptionIds: [wrongIds(q)[0]!] });
    await pause(5);
    const r3 = await attempt(q, { selectedOptionIds: correctIds(q) });
    expect([r1, r2, r3].map((r) => r.correction.isCorrect)).toEqual([true, false, true]);
    const p = await listQ({ tag: t, pageSize: 100 });
    const s = p.items.find((i) => i.id === q.id)!;
    expect(s.stats.attempts).toBe(3);
    expect(s.stats.correct).toBe(2);
    const last = Math.max(...[r1, r2, r3].map((r) => Date.parse(r.attempt.answeredAt)));
    expect(Date.parse(s.stats.lastAttemptAt!)).toBe(last);
    const o = p.items.find((i) => i.id === other.id)!;
    expect(o.stats).toEqual({ attempts: 0, correct: 0, lastAttemptAt: null });
    // O detalhe também traz as estatísticas (é summary + extras).
    expect((await getQ(q.id)).stats).toEqual(s.stats);
  });
});

// ---------- PATCH ----------

describe('PATCH /questions/:id', () => {
  it('parcial preserva o resto', async () => {
    const q = await createQ(
      singleBody({
        explanationMd: 'exp',
        topicId: topicP,
        source: 'fonte',
        year: 2020,
        tags: [tag('fica')],
      }),
    );
    const after = await patchQ(q.id, { weight: 5 });
    expect(after.weight).toBe(5);
    expect(after.statementMd).toBe(q.statementMd);
    expect(after.explanationMd).toBe('exp');
    expect(after.topicId).toBe(topicP);
    expect(after.source).toBe('fonte');
    expect(after.year).toBe(2020);
    expect(after.tags).toEqual([tag('fica')]);
    expect(after.options).toEqual(q.options);
    expect(after.version).toBe(1);
    expect(after.difficulty).toBe('medium');
    expect(await getQ(q.id)).toEqual(after);
  });

  it('type diferente → 400 type_immutable e nada muda; type igual é aceito', async () => {
    const q = await createQ(singleBody());
    const res = await h.api('PATCH', `/questions/${q.id}`, { type: 'multiple', weight: 9 });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'type_immutable' });
    expect((await getQ(q.id)).weight).toBe(1);
    const ok = await patchQ(q.id, { type: 'single', weight: 3 });
    expect(ok.type).toBe('single');
    expect(ok.weight).toBe(3);
  });

  it('mudar só o texto de uma opção (mesmo id) mantém version e o id', async () => {
    const q = await createQ(singleBody());
    const options = q.options.map((o, i) => ({
      id: o.id,
      textMd: i === 0 ? 'texto novo' : o.textMd,
      isCorrect: o.isCorrect,
    }));
    const after = await patchQ(q.id, { options });
    expect(after.version).toBe(1);
    expect(after.options.map((o) => o.id)).toEqual(q.options.map((o) => o.id));
    expect(after.options[0]!.textMd).toBe('texto novo');
  });

  it('reordenar as mesmas opções (mesmo gabarito) não muda version; a ordem do array vira position', async () => {
    const q = await createQ(singleBody());
    const rev = [...q.options]
      .reverse()
      .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect }));
    const after = await patchQ(q.id, { options: rev });
    expect(after.version).toBe(1);
    expect(after.options.map((o) => o.id)).toEqual(rev.map((o) => o.id));
  });

  it('mudar isCorrect → version+1', async () => {
    const q = await createQ(singleBody());
    const after = await patchQ(q.id, {
      options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: i === 0 })),
    });
    expect(after.version).toBe(2);
    expect(after.options.map((o) => o.isCorrect)).toEqual([true, false, false, false]);
    expect(after.options.map((o) => o.id)).toEqual(q.options.map((o) => o.id));
  });

  it('adicionar opção → version+1, ids antigos preservados', async () => {
    const q = await createQ(singleBody());
    const after = await patchQ(q.id, {
      options: [
        ...q.options.map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
        { textMd: 'nova', isCorrect: false },
      ],
    });
    expect(after.version).toBe(2);
    expect(after.options).toHaveLength(5);
    expect(after.options.slice(0, 4).map((o) => o.id)).toEqual(q.options.map((o) => o.id));
    expect(after.options[4]!.textMd).toBe('nova');
  });

  it('remover opção → version+1; some do GET mas fica no banco com deleted_at', async () => {
    const q = await createQ(singleBody());
    const removed = q.options.find((o) => !o.isCorrect)!;
    const keep = q.options.filter((o) => o.id !== removed.id);
    const after = await patchQ(q.id, {
      options: keep.map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    expect(after.version).toBe(2);
    expect(after.options.map((o) => o.id)).toEqual(keep.map((o) => o.id));
    expect((await getQ(q.id)).options.map((o) => o.id)).not.toContain(removed.id);
    const row = await h.prisma.questionOption.findUnique({ where: { id: removed.id } });
    expect(row).not.toBeNull();
    expect(row!.deletedAt).not.toBeNull();
    expect(row!.textMd).toBe(removed.textMd);
    expect(row!.questionId).toBe(q.id);
  });

  it('PATCH sem options não toca nas opções nem na version', async () => {
    const q = await createQ(multipleBody());
    const after = await patchQ(q.id, { statementMd: stmt('novo enunciado') });
    expect(after.version).toBe(1);
    expect(after.options).toEqual(q.options);
  });

  it('id de opção desconhecido → 400 invalid_option_id e nada muda', async () => {
    const q = await createQ(singleBody());
    const res = await h.api('PATCH', `/questions/${q.id}`, {
      weight: 50,
      options: q.options.map((o, i) => ({
        id: i === 0 ? randomUUID() : o.id,
        textMd: o.textMd,
        isCorrect: o.isCorrect,
      })),
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_option_id' });
    expect(await getQ(q.id)).toEqual(q);
  });

  it('id de opção de OUTRA questão → 400 invalid_option_id e as duas ficam iguais', async () => {
    const a = await createQ(singleBody());
    const b = await createQ(singleBody());
    const res = await h.api('PATCH', `/questions/${a.id}`, {
      options: [
        { id: b.options[0]!.id, textMd: 'roubada', isCorrect: true },
        { id: a.options[1]!.id, textMd: 'x', isCorrect: false },
      ],
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_option_id' });
    expect(await getQ(a.id)).toEqual(a);
    expect(await getQ(b.id)).toEqual(b);
  });

  it('revalidação: single com 2 corretas → 400 invalid_options e nada muda', async () => {
    const q = await createQ(singleBody());
    const res = await h.api('PATCH', `/questions/${q.id}`, {
      weight: 77,
      options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: i < 2 })),
    });
    expectError(res, 400, 'invalid_options');
    expect(await getQ(q.id)).toEqual(q);
  });

  it('revalidação: multiple com 1 correta e com todas corretas → 400 invalid_options', async () => {
    const q = await createQ(multipleBody());
    for (const pred of [(i: number) => i === 0, () => true]) {
      const res = await h.api('PATCH', `/questions/${q.id}`, {
        options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: pred(i) })),
      });
      expectError(res, 400, 'invalid_options');
    }
    expect(await getQ(q.id)).toEqual(q);
  });

  it('essay com options no PATCH → 400 e nada muda', async () => {
    const q = await createQ(essayBody());
    const res = await h.api('PATCH', `/questions/${q.id}`, { options: opts(2, [0]) });
    expect(res.statusCode, res.body).toBe(400);
    expect(await getQ(q.id)).toEqual(q);
  });

  it('options com 1 ou 11 itens → 400', async () => {
    const q = await createQ(singleBody());
    for (const o of [opts(1, [0]), opts(11, [0])]) {
      expect((await h.api('PATCH', `/questions/${q.id}`, { options: o })).statusCode).toBe(400);
    }
    expect(await getQ(q.id)).toEqual(q);
  });

  it('true_false: inverter correctAnswer → version+1 e gabarito invertido; mesmo valor mantém version', async () => {
    const q = await createQ(tfBody(true));
    const same = await patchQ(q.id, { correctAnswer: true });
    expect(same.version).toBe(1);
    const after = await patchQ(q.id, { correctAnswer: false });
    expect(after.version).toBe(2);
    expect(after.options.map((o) => [o.position, o.textMd, o.isCorrect])).toEqual([
      [0, 'Verdadeiro', false],
      [1, 'Falso', true],
    ]);
  });

  it('essay: answerMd atualizado; vazio → 400', async () => {
    const q = await createQ(essayBody());
    const after = await patchQ(q.id, { answerMd: 'novo gabarito' });
    expect(after.answerMd).toBe('novo gabarito');
    expect((await h.api('PATCH', `/questions/${q.id}`, { answerMd: '' })).statusCode).toBe(400);
  });

  it('tags substituem o conjunto; [] limpa', async () => {
    const q = await createQ(singleBody({ tags: [tag('a'), tag('b')] }));
    const after = await patchQ(q.id, { tags: [tag('B').toUpperCase(), tag('c')] });
    expect(sorted(after.tags)).toEqual(sorted([tag('b'), tag('c')]));
    expect(idsOf(await listQ({ tag: tag('a'), pageSize: 100 }))).not.toContain(q.id);
    expect((await patchQ(q.id, { tags: [] })).tags).toEqual([]);
  });

  it('weight/difficulty/source/year/explanation; null limpa source e year', async () => {
    const q = await createQ(singleBody({ source: 'antes', year: 2000 }));
    const a = await patchQ(q.id, {
      weight: 42,
      difficulty: 'easy',
      source: 'depois',
      year: 1999,
      explanationMd: 'nova exp',
    });
    expect([a.weight, a.difficulty, a.source, a.year, a.explanationMd]).toEqual([
      42,
      'easy',
      'depois',
      1999,
      'nova exp',
    ]);
    expect(a.version).toBe(1);
    const b = await patchQ(q.id, { source: null, year: null });
    expect(b.source).toBeNull();
    expect(b.year).toBeNull();
  });

  it('statementMd atualiza o preview', async () => {
    const q = await createQ(singleBody());
    const word = `palavra${randomUUID().slice(0, 8)}`;
    const after = await patchQ(q.id, { statementMd: `${fx.sfx} **${word}**` });
    expect(after.preview).toContain(word);
    expect(after.preview).not.toContain('**');
  });

  it('topicId/noteId: inexistente → 400 invalid_topic/invalid_note; null desvincula', async () => {
    const note = await fx.createNote();
    const q = await createQ(singleBody({ topicId: topicC, noteId: note.id }));
    const rt = await h.api('PATCH', `/questions/${q.id}`, { topicId: randomUUID() });
    expect(rt.statusCode, rt.body).toBe(400);
    expect(rt.json()).toMatchObject({ error: 'invalid_topic' });
    const rn = await h.api('PATCH', `/questions/${q.id}`, { noteId: randomUUID() });
    expect(rn.statusCode, rn.body).toBe(400);
    expect(rn.json()).toMatchObject({ error: 'invalid_note' });
    expect(await getQ(q.id)).toEqual(q);
    const after = await patchQ(q.id, { topicId: null, noteId: null });
    expect(after.topicId).toBeNull();
    expect(after.noteId).toBeNull();
  });

  it.each([
    ['weight 0', { weight: 0 }],
    ['weight 101', { weight: 101 }],
    ['year 2101', { year: 2101 }],
    ['difficulty inválida', { difficulty: 'x' }],
    ['statementMd vazio', { statementMd: '' }],
    ['21 tags', { tags: Array.from({ length: 21 }, (_, i) => `${fx.sfx}t${i}`) }],
  ])('%s → 400 e nada muda', async (_n, body) => {
    const q = await createQ(singleBody());
    expect((await h.api('PATCH', `/questions/${q.id}`, body)).statusCode).toBe(400);
    expect(await getQ(q.id)).toEqual(q);
  });

  it('PATCH em questão inexistente ou deletada → 404', async () => {
    const r = await h.api('PATCH', `/questions/${randomUUID()}`, { weight: 2 });
    expect(r.statusCode).toBe(404);
    const q = await createQ(singleBody());
    expect((await h.api('DELETE', `/questions/${q.id}`)).statusCode).toBe(204);
    const r2 = await h.api('PATCH', `/questions/${q.id}`, { weight: 2 });
    expect(r2.statusCode).toBe(404);
    expect(r2.json()).toMatchObject({ error: 'not_found' });
    const row = await h.prisma.question.findUniqueOrThrow({ where: { id: q.id } });
    expect(row.weight).toBe(1);
  });
});

// ---------- DELETE ----------

describe('DELETE /questions/:id', () => {
  it('204; depois 404 no GET/practice/attempts, some da lista; opções e tentativas permanecem; 2º DELETE → 404', async () => {
    const t = tag('del');
    const q = await createQ(singleBody({ tags: [t] }));
    const keep = await createQ(singleBody({ tags: [t] }));
    const a = await attempt(q, { selectedOptionIds: correctIds(q) });

    const del = await h.api('DELETE', `/questions/${q.id}`);
    expect(del.statusCode).toBe(204);
    expect(del.body).toBe('');

    const g = await h.api('GET', `/questions/${q.id}`);
    expect(g.statusCode).toBe(404);
    expect(g.json()).toMatchObject({ error: 'not_found' });
    expect(idsOf(await listQ({ tag: t, pageSize: 100 }))).toEqual([keep.id]);
    expect((await h.api('GET', `/questions/${q.id}/practice`)).statusCode).toBe(404);
    // Suposição: histórico de questão deletada responde 404 (a questão "não existe" para a API).
    expect((await h.api('GET', `/questions/${q.id}/attempts`)).statusCode).toBe(404);
    const post = await attemptRaw(q.id, {
      attemptId: randomUUID(),
      version: 1,
      selectedOptionIds: correctIds(q),
      responseMs: 1,
    });
    expect(post.statusCode).toBe(404);

    const row = await h.prisma.question.findUniqueOrThrow({ where: { id: q.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(await h.prisma.questionOption.count({ where: { questionId: q.id } })).toBe(4);
    const att = await h.prisma.questionAttempt.findUnique({ where: { id: a.attempt.id } });
    expect(att).not.toBeNull();

    expect((await h.api('DELETE', `/questions/${q.id}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', `/questions/${randomUUID()}`)).statusCode).toBe(404);
    // A vizinha não foi afetada.
    expect((await getQ(keep.id)).id).toBe(keep.id);
  });
});

// ---------- Prática ----------

describe('GET /questions/:id/practice', () => {
  it('single: sem isCorrect, explanationMd, answerMd; selectCount null; opções por position', async () => {
    const exp = `explicacao-${randomUUID()}`;
    const q = await createQ(singleBody({ explanationMd: exp, topicId: topicP, tags: [tag('pr')] }));
    const { p, raw } = await practice(q.id);
    expect(p.id).toBe(q.id);
    expect(p.type).toBe('single');
    expect(p.version).toBe(1);
    expect(p.statementMd).toBe(q.statementMd);
    expect(p.selectCount).toBeNull();
    expect(p.topicId).toBe(topicP);
    expect(p.tags).toEqual([tag('pr')]);
    expect(p.options.map((o) => [o.id, o.position, o.textMd])).toEqual(
      q.options.map((o) => [o.id, o.position, o.textMd]),
    );
    expect(raw).not.toHaveProperty('explanationMd');
    expect(raw).not.toHaveProperty('answerMd');
    for (const o of raw.options as Body[]) expect(o).not.toHaveProperty('isCorrect');
    expect(JSON.stringify(raw)).not.toContain(exp);
    expect(JSON.stringify(raw)).not.toContain('isCorrect');
  });

  it('multiple: selectCount = nº de corretas (2 e 3)', async () => {
    const a = await createQ(multipleBody());
    expect((await practice(a.id)).p.selectCount).toBe(2);
    const b = await createQ(multipleBody({ options: opts(5, [0, 2, 4]) }));
    expect((await practice(b.id)).p.selectCount).toBe(3);
  });

  it('true_false: 2 opções, selectCount null, sem gabarito', async () => {
    const q = await createQ(tfBody(false));
    const { p, raw } = await practice(q.id);
    expect(p.options.map((o) => o.textMd)).toEqual(['Verdadeiro', 'Falso']);
    expect(p.selectCount).toBeNull();
    expect(JSON.stringify(raw)).not.toContain('isCorrect');
    expect(raw).not.toHaveProperty('correctAnswer');
  });

  it('essay: sem opções, selectCount null, sem answerMd', async () => {
    const answerMd = `segredo-${randomUUID()}`;
    const q = await createQ(essayBody({ answerMd }));
    const { p, raw } = await practice(q.id);
    expect(p.options).toEqual([]);
    expect(p.selectCount).toBeNull();
    expect(JSON.stringify(raw)).not.toContain(answerMd);
  });

  it('só opções ativas e version atual depois de PATCH que remove opção', async () => {
    const q = await createQ(multipleBody({ options: opts(5, [0, 1]) }));
    const removed = q.options[4]!;
    await patchQ(q.id, {
      options: q.options
        .slice(0, 4)
        .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    const { p } = await practice(q.id);
    expect(p.version).toBe(2);
    expect(p.options.map((o) => o.id)).not.toContain(removed.id);
    expect(p.options).toHaveLength(4);
  });

  it('inexistente → 404', async () => {
    const r = await h.api('GET', `/questions/${randomUUID()}/practice`);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
  });
});

// ---------- Tentativas ----------

describe('POST /questions/:id/attempts: correção', () => {
  it('single certa → 201 isCorrect, correctOptionIds, explanationMd, answerMd null', async () => {
    const q = await createQ(singleBody({ explanationMd: 'a explicação' }));
    const r = await attempt(q, { selectedOptionIds: correctIds(q), responseMs: 1234 });
    expect(r.correction.isCorrect).toBe(true);
    expect(r.correction.correctOptionIds).toEqual(correctIds(q));
    expect(r.correction.explanationMd).toBe('a explicação');
    expect(r.correction.answerMd).toBeNull();
    expect(r.attempt.isCorrect).toBe(true);
    expect(r.attempt.selectedOptionIds).toEqual(correctIds(q));
    expect(r.attempt.responseMs).toBe(1234);
    expect(r.attempt.questionVersion).toBe(1);
    expect(r.attempt.outdated).toBe(false);
    expectIso(r.attempt.answeredAt);
  });

  it('single errada → isCorrect false (e selfAssessment true é ignorado)', async () => {
    const q = await createQ(singleBody());
    const r = await attempt(q, { selectedOptionIds: [wrongIds(q)[0]!], selfAssessment: true });
    expect(r.correction.isCorrect).toBe(false);
    expect(r.attempt.isCorrect).toBe(false);
    expect(r.correction.correctOptionIds).toEqual(correctIds(q));
  });

  it('single com certa + errada → false', async () => {
    const q = await createQ(singleBody());
    const r = await attempt(q, { selectedOptionIds: [correctIds(q)[0]!, wrongIds(q)[0]!] });
    expect(r.correction.isCorrect).toBe(false);
  });

  it('multiple: total → true; subconjunto → false; superconjunto → false; ordem trocada → true', async () => {
    const q = await createQ(multipleBody());
    const [c1, c2] = correctIds(q) as [string, string];
    const w = wrongIds(q)[0]!;
    expect((await attempt(q, { selectedOptionIds: [c1, c2] })).correction.isCorrect).toBe(true);
    expect((await attempt(q, { selectedOptionIds: [c1] })).correction.isCorrect).toBe(false);
    expect((await attempt(q, { selectedOptionIds: [c1, c2, w] })).correction.isCorrect).toBe(false);
    expect((await attempt(q, { selectedOptionIds: [c2, c1] })).correction.isCorrect).toBe(true);
    expect((await attempt(q, { selectedOptionIds: [c1, w] })).correction.isCorrect).toBe(false);
    const r = await attempt(q, { selectedOptionIds: [c2, c1] });
    expect(sorted(r.correction.correctOptionIds)).toEqual(sorted([c1, c2]));
  });

  it.each([true, false])('true_false (gabarito %s): certa → true, errada → false', async (ans) => {
    const q = await createQ(tfBody(ans));
    const v = q.options.find((o) => o.textMd === 'Verdadeiro')!.id;
    const f = q.options.find((o) => o.textMd === 'Falso')!.id;
    const right = ans ? v : f;
    const wrong = ans ? f : v;
    const r1 = await attempt(q, { selectedOptionIds: [right] });
    expect(r1.correction.isCorrect).toBe(true);
    expect(r1.correction.correctOptionIds).toEqual([right]);
    expect((await attempt(q, { selectedOptionIds: [wrong] })).correction.isCorrect).toBe(false);
  });

  it.each([true, false])(
    'essay selfAssessment=%s → isCorrect = selfAssessment; devolve answerMd',
    async (self) => {
      const answerMd = `modelo-${randomUUID()}`;
      const q = await createQ(essayBody({ answerMd, explanationMd: 'exp essay' }));
      const r = await attempt(q, { selfAssessment: self, textAnswer: 'minha resposta' });
      expect(r.correction.isCorrect).toBe(self);
      expect(r.attempt.isCorrect).toBe(self);
      expect(r.correction.answerMd).toBe(answerMd);
      expect(r.correction.explanationMd).toBe('exp essay');
      expect(r.correction.correctOptionIds).toEqual([]);
      expect(r.attempt.selectedOptionIds).toBeNull();
      const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: r.attempt.id } });
      expect(row.isCorrect).toBe(self);
      expect(row.selectedOptionIds).toBeNull();
      expect(row.textAnswer).toBe('minha resposta');
    },
  );

  it('linha no banco: is_correct, selected_option_ids (JSON), response_ms, source practice, question_version', async () => {
    const q = await createQ(multipleBody());
    const sel = [...correctIds(q)].reverse();
    const r = await attempt(q, { selectedOptionIds: sel, responseMs: 777 });
    const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: r.attempt.id } });
    expect(row.questionId).toBe(q.id);
    expect(row.isCorrect).toBe(true);
    expect(sorted(JSON.parse(row.selectedOptionIds!) as string[])).toEqual(sorted(sel));
    expect(row.responseMs).toBe(777);
    expect(row.source).toBe('practice');
    expect(row.questionVersion).toBe(1);
    expect(Math.abs(row.answeredAt.getTime() - Date.parse(r.attempt.answeredAt))).toBeLessThan(
      1000,
    );
  });
});

describe('POST /questions/:id/attempts: erros (e nenhuma linha gravada)', () => {
  async function expectNoRow(attemptId: string): Promise<void> {
    expect(await h.prisma.questionAttempt.count({ where: { id: attemptId } })).toBe(0);
  }

  it('essay sem selfAssessment → 400 self_assessment_required', async () => {
    const q = await createQ(essayBody());
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, { attemptId, version: 1, textAnswer: 'x', responseMs: 1 });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'self_assessment_required' });
    await expectNoRow(attemptId);
  });

  it('selectedOptionIds em essay → 400 invalid_selection', async () => {
    const q = await createQ(essayBody());
    const other = await createQ(singleBody());
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selfAssessment: true,
      selectedOptionIds: [other.options[0]!.id],
      responseMs: 1,
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_selection' });
    await expectNoRow(attemptId);
  });

  it('id de opção de OUTRA questão → 400 invalid_selection', async () => {
    const q = await createQ(singleBody());
    const other = await createQ(singleBody());
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selectedOptionIds: [correctIds(other)[0]!],
      responseMs: 1,
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_selection' });
    await expectNoRow(attemptId);
  });

  it('id de opção removida (soft) da própria questão → 400 invalid_selection', async () => {
    const q = await createQ(singleBody());
    const removed = wrongIds(q)[0]!;
    const after = await patchQ(q.id, {
      options: q.options
        .filter((o) => o.id !== removed)
        .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, {
      attemptId,
      version: after.version,
      selectedOptionIds: [removed],
      responseMs: 1,
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_selection' });
    await expectNoRow(attemptId);
  });

  it('seleção vazia ou ausente em tipo com opções → 400 empty_selection', async () => {
    const q = await createQ(singleBody());
    for (const extra of [{ selectedOptionIds: [] }, {}]) {
      const attemptId = randomUUID();
      const res = await attemptRaw(q.id, { attemptId, version: 1, responseMs: 1, ...extra });
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ error: 'empty_selection' });
      await expectNoRow(attemptId);
    }
  });

  it('ids repetidos → 400', async () => {
    const q = await createQ(singleBody());
    const c = correctIds(q)[0]!;
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selectedOptionIds: [c, c],
      responseMs: 1,
    });
    expect(res.statusCode, res.body).toBe(400);
    await expectNoRow(attemptId);
  });

  it.each([
    ['responseMs > 3.600.000', { responseMs: 3_600_001 }],
    ['responseMs negativo', { responseMs: -1 }],
    ['responseMs não inteiro', { responseMs: 1.5 }],
    ['responseMs ausente', { responseMs: undefined }],
    ['version 0', { version: 0 }],
    ['attemptId malformado', { attemptId: 'abc' }],
    [
      'selectedOptionIds com 11',
      { selectedOptionIds: Array.from({ length: 11 }, () => randomUUID()) },
    ],
    ['selectedOptionIds não-uuid', { selectedOptionIds: ['abc'] }],
    ['textAnswer > 20000', { textAnswer: 'x'.repeat(20_001) }],
  ])('%s → 400', async (_n, extra) => {
    const q = await createQ(singleBody());
    const attemptId = randomUUID();
    const body: Body = {
      attemptId,
      version: 1,
      selectedOptionIds: correctIds(q),
      responseMs: 1,
      ...extra,
    };
    for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
    const res = await attemptRaw(q.id, body);
    expect(res.statusCode, res.body).toBe(400);
    await expectNoRow(attemptId);
  });

  it('responseMs = 3.600.000 e 0 são aceitos', async () => {
    const q = await createQ(singleBody());
    expect(
      (await attempt(q, { selectedOptionIds: correctIds(q), responseMs: 3_600_000 })).attempt
        .responseMs,
    ).toBe(3_600_000);
    expect(
      (await attempt(q, { selectedOptionIds: correctIds(q), responseMs: 0 })).attempt.responseMs,
    ).toBe(0);
  });

  it('questão inexistente → 404', async () => {
    const attemptId = randomUUID();
    const res = await attemptRaw(randomUUID(), {
      attemptId,
      version: 1,
      selectedOptionIds: [randomUUID()],
      responseMs: 1,
    });
    expect(res.statusCode).toBe(404);
    await expectNoRow(attemptId);
  });

  it('version diferente → 409 question_changed (depois de PATCH que mudou isCorrect); com a nova → 201', async () => {
    const q = await createQ(singleBody());
    const after = await patchQ(q.id, {
      options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: i === 3 })),
    });
    expect(after.version).toBe(2);
    const attemptId = randomUUID();
    const res = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selectedOptionIds: [q.options[3]!.id],
      responseMs: 1,
    });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ error: 'question_changed' });
    await expectNoRow(attemptId);
    // Versão do futuro também é diferente da atual.
    const fut = await attemptRaw(q.id, {
      attemptId: randomUUID(),
      version: 3,
      selectedOptionIds: [q.options[3]!.id],
      responseMs: 1,
    });
    expect(fut.statusCode).toBe(409);
    const ok = await attempt(after, { selectedOptionIds: [q.options[3]!.id] });
    expect(ok.correction.isCorrect).toBe(true);
    expect(ok.attempt.questionVersion).toBe(2);
  });
});

describe('POST /questions/:id/attempts: idempotência e concorrência', () => {
  it('mesmo attemptId reenviado → 200 com o mesmo payload e UMA linha no banco', async () => {
    const q = await createQ(singleBody());
    const body = {
      attemptId: randomUUID(),
      version: 1,
      selectedOptionIds: correctIds(q),
      responseMs: 500,
    };
    const r1 = await attemptRaw(q.id, body);
    expect(r1.statusCode, r1.body).toBe(201);
    const r2 = await attemptRaw(q.id, body);
    expect(r2.statusCode, r2.body).toBe(200);
    expect(attemptResultSchema.parse(r2.json())).toEqual(attemptResultSchema.parse(r1.json()));
    expect(await h.prisma.questionAttempt.count({ where: { id: body.attemptId } })).toBe(1);
  });

  it('replay com outra seleção devolve o payload ORIGINAL (a chave é o attemptId)', async () => {
    const q = await createQ(singleBody());
    const attemptId = randomUUID();
    const r1 = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selectedOptionIds: correctIds(q),
      responseMs: 1,
    });
    expect(r1.statusCode).toBe(201);
    const r2 = await attemptRaw(q.id, {
      attemptId,
      version: 1,
      selectedOptionIds: [wrongIds(q)[0]!],
      responseMs: 2,
    });
    expect(r2.statusCode, r2.body).toBe(200);
    expect(r2.json()).toEqual(r1.json());
    const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.isCorrect).toBe(true);
    expect(row.responseMs).toBe(1);
  });

  it('mesmo attemptId em OUTRA questão → 409 attempt_conflict; a linha original intacta', async () => {
    const a = await createQ(singleBody());
    const b = await createQ(singleBody());
    const attemptId = randomUUID();
    const r1 = await attemptRaw(a.id, {
      attemptId,
      version: 1,
      selectedOptionIds: correctIds(a),
      responseMs: 1,
    });
    expect(r1.statusCode).toBe(201);
    const r2 = await attemptRaw(b.id, {
      attemptId,
      version: 1,
      selectedOptionIds: correctIds(b),
      responseMs: 1,
    });
    expect(r2.statusCode, r2.body).toBe(409);
    expect(r2.json()).toMatchObject({ error: 'attempt_conflict' });
    const rows = await h.prisma.questionAttempt.findMany({ where: { id: attemptId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.questionId).toBe(a.id);
    expect((await history(b.id)).total).toBe(0);
  });

  it('duas requisições concorrentes com o MESMO attemptId → uma linha, 201 + 200, nunca 5xx', async () => {
    for (let round = 0; round < 3; round++) {
      const q = await createQ(singleBody());
      const body = {
        attemptId: randomUUID(),
        version: 1,
        selectedOptionIds: correctIds(q),
        responseMs: 9,
      };
      const [r1, r2] = await Promise.all([attemptRaw(q.id, body), attemptRaw(q.id, body)]);
      const codes = [r1.statusCode, r2.statusCode].sort();
      expect(codes, `${r1.body} | ${r2.body}`).toEqual([200, 201]);
      expect(r1.json()).toEqual(r2.json());
      expect(await h.prisma.questionAttempt.count({ where: { id: body.attemptId } })).toBe(1);
    }
  });

  it('concorrência: mesmo attemptId em duas questões ao mesmo tempo → uma 201 e uma 409, uma linha', async () => {
    const a = await createQ(singleBody());
    const b = await createQ(singleBody());
    const attemptId = randomUUID();
    const [ra, rb] = await Promise.all([
      attemptRaw(a.id, { attemptId, version: 1, selectedOptionIds: correctIds(a), responseMs: 1 }),
      attemptRaw(b.id, { attemptId, version: 1, selectedOptionIds: correctIds(b), responseMs: 1 }),
    ]);
    expect([ra.statusCode, rb.statusCode].sort(), `${ra.body} | ${rb.body}`).toEqual([201, 409]);
    expect(await h.prisma.questionAttempt.count({ where: { id: attemptId } })).toBe(1);
  });
});

describe('POST /questions/:id/attempts: study_day e question_version', () => {
  async function patchSettings(body: Partial<Settings>): Promise<void> {
    const res = await h.api('PATCH', '/settings', body);
    expect(res.statusCode, res.body).toBe(200);
  }

  it('study_day = localDayKey(now, tz das settings)', async () => {
    const s = await readSettings(h);
    const q = await createQ(singleBody());
    const k1 = localDayKey(new Date(), s.timezone);
    const r = await attempt(q, { selectedOptionIds: correctIds(q) });
    const k2 = localDayKey(new Date(), s.timezone);
    const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: r.attempt.id } });
    expect([k1, k2]).toContain(dayKeyOf(row.studyDay));
  });

  it('study_day segue o fuso das settings (fuso em que o dia local difere do atual)', async () => {
    const s = await readSettings(h);
    const now = new Date();
    const cur = localDayKey(now, s.timezone);
    const tz = ['Pacific/Kiritimati', 'Etc/GMT+12'].find((z) => localDayKey(now, z) !== cur);
    expect(tz).toBeDefined();
    const q = await createQ(singleBody());
    try {
      await patchSettings({ timezone: tz! });
      const k1 = localDayKey(new Date(), tz!);
      const r = await attempt(q, { selectedOptionIds: correctIds(q) });
      const k2 = localDayKey(new Date(), tz!);
      const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: r.attempt.id } });
      expect([k1, k2]).toContain(dayKeyOf(row.studyDay));
    } finally {
      await patchSettings({ timezone: s.timezone });
    }
  });

  it('question_version = version da época', async () => {
    const q = await createQ(singleBody());
    const r1 = await attempt(q, { selectedOptionIds: correctIds(q) });
    const v2 = await patchQ(q.id, {
      options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: i === 0 })),
    });
    const r2 = await attempt(v2, { selectedOptionIds: correctIds(v2) });
    const rows = await h.prisma.questionAttempt.findMany({
      where: { id: { in: [r1.attempt.id, r2.attempt.id] } },
    });
    const byId = new Map(rows.map((r) => [r.id, r.questionVersion]));
    expect(byId.get(r1.attempt.id)).toBe(1);
    expect(byId.get(r2.attempt.id)).toBe(2);
  });
});

// ---------- Histórico ----------

describe('GET /questions/:id/attempts', () => {
  it('paginado, answeredAt desc, só desta questão; selectedOptionIds corretos', async () => {
    const q = await createQ(multipleBody());
    const other = await createQ(singleBody());
    const otherAttempt = await attempt(other, { selectedOptionIds: correctIds(other) });
    const sels = [correctIds(q), [correctIds(q)[0]!], [wrongIds(q)[0]!, correctIds(q)[1]!]];
    const made: AttemptResult[] = [];
    for (const s of sels) {
      made.push(await attempt(q, { selectedOptionIds: s }));
      await pause(5);
    }
    const all = await history(q.id, { pageSize: 100 });
    expect(all.total).toBe(3);
    expect(all.items.map((i) => i.id)).toEqual(made.map((m) => m.attempt.id).reverse());
    expect(all.items.map((i) => i.id)).not.toContain(otherAttempt.attempt.id);
    for (let i = 1; i < all.items.length; i++) {
      expect(Date.parse(all.items[i - 1]!.answeredAt)).toBeGreaterThanOrEqual(
        Date.parse(all.items[i]!.answeredAt),
      );
    }
    for (const m of made) {
      const e = all.items.find((i) => i.id === m.attempt.id)!;
      expect(sorted(e.selectedOptionIds!)).toEqual(sorted(m.attempt.selectedOptionIds!));
      expect(e.isCorrect).toBe(m.attempt.isCorrect);
      expect(e.questionVersion).toBe(1);
      expect(e.outdated).toBe(false);
      expect(e.responseMs).toBe(1000);
    }
    expect(all.items.map((i) => i.isCorrect)).toEqual([false, false, true]);

    const seen: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const p = await history(q.id, { pageSize: 1, page });
      expect(p.total).toBe(3);
      expect(p.page).toBe(page);
      expect(p.pageSize).toBe(1);
      expect(p.items).toHaveLength(1);
      seen.push(p.items[0]!.id);
    }
    expect(seen).toEqual(all.items.map((i) => i.id));
    expect((await history(q.id, { pageSize: 1, page: 4 })).items).toEqual([]);
  });

  it('page 10001 e pageSize 101 → 400', async () => {
    const q = await createQ(singleBody());
    expect((await h.api('GET', `/questions/${q.id}/attempts?page=10001`)).statusCode).toBe(400);
    expect((await h.api('GET', `/questions/${q.id}/attempts?pageSize=101`)).statusCode).toBe(400);
  });

  it('questão inexistente → 404', async () => {
    const r = await h.api('GET', `/questions/${randomUUID()}/attempts`);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
  });

  it('outdated: false na versão atual; true depois de PATCH que muda o gabarito; texto-only não desatualiza', async () => {
    const q = await createQ(singleBody());
    const r1 = await attempt(q, { selectedOptionIds: correctIds(q) });
    // Só texto: version continua 1, tentativa continua atual.
    await patchQ(q.id, {
      options: q.options.map((o) => ({
        id: o.id,
        textMd: `${o.textMd} (rev)`,
        isCorrect: o.isCorrect,
      })),
    });
    expect((await history(q.id)).items[0]!.outdated).toBe(false);
    const v2 = await patchQ(q.id, {
      options: q.options.map((o, i) => ({ id: o.id, textMd: o.textMd, isCorrect: i === 2 })),
    });
    expect(v2.version).toBe(2);
    await pause(5);
    const r2 = await attempt(v2, { selectedOptionIds: correctIds(v2) });
    const hist = await history(q.id);
    const old = hist.items.find((i) => i.id === r1.attempt.id)!;
    const cur = hist.items.find((i) => i.id === r2.attempt.id)!;
    expect(old.outdated).toBe(true);
    expect(old.questionVersion).toBe(1);
    // is_correct congelado: a tentativa antiga continua "certa" mesmo com o gabarito novo.
    expect(old.isCorrect).toBe(true);
    expect(cur.outdated).toBe(false);
    expect(cur.questionVersion).toBe(2);
  });

  it('true_false: inverter correctAnswer desatualiza o histórico', async () => {
    const q = await createQ(tfBody(true));
    const r = await attempt(q, { selectedOptionIds: correctIds(q) });
    await patchQ(q.id, { correctAnswer: false });
    const e = (await history(q.id)).items.find((i) => i.id === r.attempt.id)!;
    expect(e.outdated).toBe(true);
    expect(e.isCorrect).toBe(true);
  });

  it('essay: selectedOptionIds null no histórico', async () => {
    const q = await createQ(essayBody());
    await attempt(q, { selfAssessment: false });
    const e = (await history(q.id)).items[0]!;
    expect(e.selectedOptionIds).toBeNull();
    expect(e.isCorrect).toBe(false);
  });
});

describe('edição com tentativas', () => {
  it('remover a opção marcada: tentativa antiga legível (ids preservados), outdated true, texto no banco', async () => {
    const q = await createQ(singleBody());
    const marked = wrongIds(q)[0]!;
    const markedText = q.options.find((o) => o.id === marked)!.textMd;
    const r = await attempt(q, { selectedOptionIds: [marked] });
    expect(r.correction.isCorrect).toBe(false);
    const after = await patchQ(q.id, {
      options: q.options
        .filter((o) => o.id !== marked)
        .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    expect(after.version).toBe(2);
    const hist = await history(q.id);
    const e = hist.items.find((i) => i.id === r.attempt.id)!;
    expect(e.selectedOptionIds).toEqual([marked]);
    expect(e.outdated).toBe(true);
    expect(e.isCorrect).toBe(false);
    const opt = await h.prisma.questionOption.findUniqueOrThrow({ where: { id: marked } });
    expect(opt.textMd).toBe(markedText);
    expect(opt.deletedAt).not.toBeNull();
    // Estatística continua contando a tentativa antiga.
    expect((await getQ(q.id)).stats.attempts).toBe(1);
  });
});
