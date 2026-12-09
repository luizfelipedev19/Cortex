import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { hash } from '@node-rs/argon2';
import {
  QUESTION_CSV_HEADER,
  detectDelimiter,
  importReportSchema,
  parseCsv,
  questionDetailSchema,
  questionsExportJsonSchema,
  questionsPageSchema,
  searchResponseSchema,
  serializeCsvRow,
  topicSchema,
} from '@cortex/shared';
import type { CsvDelimiter, ImportReport, QuestionDetail } from '@cortex/shared';
import { buildApp } from '../src/app.js';
import { createPrisma } from '../src/plugins/db.js';
import { config, deleteTestUser, expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, qs } from './helpers/fixtures.js';

// Contrato: docs/adr/0003-mvp2.md — Decisões (import/export sem estado, streaming), Regras (Duplicata),
// API → Import/export, Formatos (JSON v1, Resolução de tema, CSV v1, ImportReport), U4, Riscos.
// Banco de dev com dados reais: todo enunciado importado/criado carrega fx.sfx; tags e temas também.
// O afterAll apaga só o que este arquivo criou. Nenhuma contagem global.

let h: Harness;
const fx = new Fixtures(() => h);
const sfx = fx.sfx;
const tok = `zt${sfx}`;
const questionIds = new Set<string>();

// Trilha A (destino padrão dos imports): Pai > Filho; Único; Ramo1 > Dup; Ramo2 > Dup.
// Trilha B (ida e volta / tema estrangeiro): Pai > Filho; Único; Estrangeiro.
const PAI = `Pai ${sfx}`;
const FILHO = `Filho ${sfx}`;
const UNICO = `Único ${sfx}`;
const RAMO1 = `Ramo1 ${sfx}`;
const RAMO2 = `Ramo2 ${sfx}`;
const DUP = `Dup ${sfx}`;
const PATH_PF = `${PAI} > ${FILHO}`;

let trackA = '';
let trackB = '';
let tA = { pai: '', filho: '', unico: '', ramo1: '', ramo2: '', dup1: '', dup2: '' };
let tB = { pai: '', filho: '', unico: '', est: '' };

async function mkNamedTopic(trackId: string, name: string, parentId?: string): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, parentId, name });
  expect([200, 201], res.body).toContain(res.statusCode);
  return topicSchema.parse(res.json()).id;
}

beforeAll(async () => {
  h = await setupHarness();
  trackA = await fx.mkTrack();
  trackB = await fx.mkTrack();
  const pai = await mkNamedTopic(trackA, PAI);
  const ramo1 = await mkNamedTopic(trackA, RAMO1);
  const ramo2 = await mkNamedTopic(trackA, RAMO2);
  tA = {
    pai,
    filho: await mkNamedTopic(trackA, FILHO, pai),
    unico: await mkNamedTopic(trackA, UNICO),
    ramo1,
    ramo2,
    dup1: await mkNamedTopic(trackA, DUP, ramo1),
    dup2: await mkNamedTopic(trackA, DUP, ramo2),
  };
  const paiB = await mkNamedTopic(trackB, PAI);
  tB = {
    pai: paiB,
    filho: await mkNamedTopic(trackB, FILHO, paiB),
    unico: await mkNamedTopic(trackB, UNICO),
    est: await mkNamedTopic(trackB, `Estrangeiro ${sfx}`),
  };
}, 60_000);

afterAll(async () => {
  if (!h) return;
  const { prisma } = h;
  const stray = await prisma.question.findMany({
    where: { OR: [{ statementMd: { contains: sfx } }, { source: { contains: sfx } }] },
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
  // Tags com sfx e trilhas (DELETE /tracks; fallback apaga temas folha a folha).
  await fx.cleanup();
  await h.close();
}, 120_000);

// ---------- helpers ----------

type Body = Record<string, unknown>;
type Item = Record<string, unknown>;

const marker = (): string => `${sfx}-${randomUUID().slice(0, 8)}`;
const sorted = (a: readonly string[]): string[] => [...a].sort();
const H: string[] = [...QUESTION_CSV_HEADER];

const jsonDoc = (questions: unknown[], version: number = 1): string =>
  JSON.stringify({ version, exportedAt: new Date().toISOString(), questions });

type CsvRow = Partial<Record<string, string>>;
function csvDoc(
  rows: CsvRow[],
  o: { delim?: CsvDelimiter; bom?: boolean; header?: string[] } = {},
): string {
  const header = o.header ?? H;
  const d = o.delim ?? ',';
  const body = rows
    .map((r) =>
      serializeCsvRow(
        header.map((c) => r[c] ?? ''),
        d,
      ),
    )
    .join('');
  return (o.bom === false ? '' : '﻿') + serializeCsvRow(header, d) + body;
}

function importRaw(payload: Body): Promise<LightMyRequestResponse> {
  return h.api('POST', '/questions/import', payload);
}

async function imp(
  format: 'json' | 'csv',
  content: string,
  dryRun?: boolean,
  trackId: string = trackA,
): Promise<ImportReport> {
  const payload: Body = { format, trackId, content };
  if (dryRun !== undefined) payload.dryRun = dryRun;
  const res = await importRaw(payload);
  expect(res.statusCode, res.body.slice(0, 2000)).toBe(200);
  return importReportSchema.parse(res.json());
}

const countM = (m: string): Promise<number> =>
  h.prisma.question.count({ where: { statementMd: { contains: m } } });

async function getQ(id: string): Promise<QuestionDetail> {
  const res = await h.api('GET', `/questions/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return questionDetailSchema.parse(res.json());
}

/** A questão ativa cujo enunciado contém `needle` (deve haver exatamente uma). */
async function oneBy(needle: string, exclude: string[] = []): Promise<QuestionDetail> {
  const rows = await h.prisma.question.findMany({
    where: { statementMd: { contains: needle }, deletedAt: null, id: { notIn: exclude } },
    select: { id: true },
  });
  expect(rows, needle).toHaveLength(1);
  questionIds.add(rows[0]!.id);
  return getQ(rows[0]!.id);
}

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', payload);
  expect(res.statusCode, res.body).toBe(201);
  const q = questionDetailSchema.parse(res.json());
  questionIds.add(q.id);
  return q;
}

const errsAt = (r: ImportReport, row: number) => r.errors.filter((e) => e.row === row);
const codes = (r: ImportReport): string[] => r.errors.map((e) => e.code);

function expectFileError(r: ImportReport, code: string): void {
  expect(r.valid).toBe(false);
  expect(r.created).toBe(0);
  const e = r.errors.find((x) => x.code === code);
  expect(e, JSON.stringify(r.errors)).toBeDefined();
  expect(e!.row).toBe(0);
}

const optsOf = (q: QuestionDetail) => q.options.map((o) => [o.textMd, o.isCorrect] as const);

async function exportRaw(
  params: Record<string, string | number | undefined>,
): Promise<LightMyRequestResponse> {
  return h.api('GET', `/questions/export${qs(params)}`);
}

interface ExportedJson {
  raw: { version: unknown; exportedAt: unknown; questions: Array<Record<string, unknown>> };
  doc: ReturnType<typeof questionsExportJsonSchema.parse>;
}
async function exportJson(params: Record<string, string | undefined>): Promise<ExportedJson> {
  const res = await exportRaw({ format: 'json', ...params });
  expect(res.statusCode, res.body.slice(0, 2000)).toBe(200);
  const raw = JSON.parse(res.body) as ExportedJson['raw'];
  return { raw, doc: questionsExportJsonSchema.parse(raw) };
}

/** CSV exportado → registros (sem BOM) como mapas coluna → célula. */
function readCsv(
  body: string,
  delim: CsvDelimiter = ',',
): { header: string[]; rows: Array<Record<string, string>> } {
  const text = body.startsWith('﻿') ? body.slice(1) : body;
  const parsed = parseCsv(text, { delimiter: delim, maxRecords: 100_000, maxFields: 1000 });
  if (!parsed.ok)
    throw new Error(`CSV exportado inválido: ${parsed.error} na linha ${parsed.line}`);
  const [head, ...rest] = parsed.records;
  const header = head!.cells;
  return {
    header,
    rows: rest.map((r) => Object.fromEntries(header.map((c, i) => [c, r.cells[i] ?? '']))),
  };
}

async function exportCsv(params: Record<string, string | undefined>, delim: CsvDelimiter = ',') {
  const res = await exportRaw({
    format: 'csv',
    ...params,
    ...(delim === ';' ? { delimiter: ';' } : {}),
  });
  expect(res.statusCode, res.body.slice(0, 2000)).toBe(200);
  return { res, ...readCsv(res.body, delim) };
}

const single = (stmt: string, extra: Item = {}): Item => ({
  type: 'single',
  statementMd: stmt,
  options: [
    { textMd: 'a', isCorrect: false },
    { textMd: 'b', isCorrect: true },
    { textMd: 'c', isCorrect: false },
  ],
  ...extra,
});
const essay = (stmt: string, extra: Item = {}): Item => ({
  type: 'essay',
  statementMd: stmt,
  answerMd: 'modelo',
  ...extra,
});

function expectAttachment(res: LightMyRequestResponse, ext: 'json' | 'csv'): void {
  const cd = String(res.headers['content-disposition'] ?? '');
  const m = /^attachment;\s*filename="?cortex-questoes-(\d{4})(\d{2})(\d{2})\.(json|csv)"?$/.exec(
    cd,
  );
  expect(m, cd).not.toBeNull();
  expect(m![4]).toBe(ext);
  const day = Date.UTC(Number(m![1]), Number(m![2]) - 1, Number(m![3]));
  // Dia de hoje (UTC ou fuso local): no máximo 1 dia de diferença.
  expect(Math.abs(day - Date.now())).toBeLessThan(2 * 86_400_000);
}

// =====================================================================
// Autenticação e validação do request
// =====================================================================

describe('401 sem cookie', () => {
  it('POST /questions/import sem cookie → 401 e nada gravado', async () => {
    const m = marker();
    const res = await h.anon('POST', '/questions/import', {
      format: 'json',
      trackId: trackA,
      content: jsonDoc([essay(`anon ${m}`)]),
      dryRun: false,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
    expect(await countM(m)).toBe(0);
  });

  it.each(['json', 'csv'])(
    'GET /questions/export?format=%s sem cookie → 401 sem vazar conteúdo',
    async (format) => {
      const m = marker();
      await createQ({
        type: 'essay',
        statementMd: `segredo ${m}`,
        answerMd: 'x',
        tags: [fx.tag('anon')],
      });
      const res = await h.anon('GET', `/questions/export${qs({ format, tag: fx.tag('anon') })}`);
      expect(res.statusCode).toBe(401);
      expect(res.body).not.toContain(m);
    },
  );
});

describe('POST /questions/import: validação do request', () => {
  it('trilha inexistente → 404 e nada gravado', async () => {
    const m = marker();
    const res = await importRaw({
      format: 'json',
      trackId: randomUUID(),
      content: jsonDoc([essay(`sem trilha ${m}`)]),
      dryRun: false,
    });
    expect(res.statusCode, res.body).toBe(404);
    expect(await countM(m)).toBe(0);
  });

  it.each([
    ['trackId malformado', { format: 'json', trackId: 'abc', content: '{}' }],
    ['sem trackId', { format: 'json', content: '{}' }],
    ['format desconhecido', { format: 'xml', trackId: '__A__', content: '{}' }],
    ['sem content', { format: 'json', trackId: '__A__' }],
    ['content não string', { format: 'json', trackId: '__A__', content: { version: 1 } }],
    ['dryRun não booleano', { format: 'json', trackId: '__A__', content: '{}', dryRun: 'no' }],
  ] as const)('%s → 400', async (_n, body) => {
    const payload = JSON.parse(JSON.stringify(body).replace('__A__', trackA)) as Body;
    const res = await importRaw(payload);
    expect(res.statusCode, res.body).toBe(400);
  });

  it('content com 5.000.001 chars → 400 e nada gravado; 5.000.000 é aceito (200)', async () => {
    const m = marker();
    const base = jsonDoc([essay(`grande ${m}`)]);
    const over = base + ' '.repeat(5_000_001 - base.length);
    expect(over).toHaveLength(5_000_001);
    const r1 = await importRaw({ format: 'json', trackId: trackA, content: over, dryRun: false });
    expect(r1.statusCode).toBe(400);
    expect(await countM(m)).toBe(0);

    const exact = base + ' '.repeat(5_000_000 - base.length);
    const r2 = await importRaw({ format: 'json', trackId: trackA, content: exact, dryRun: true });
    expect(r2.statusCode, r2.body.slice(0, 500)).toBe(200);
    const rep = importReportSchema.parse(r2.json());
    expect(rep.valid).toBe(true);
    expect(rep.total).toBe(1);
  }, 60_000);

  it('5 MB de aspas (o escape JSON dobra o body, ~10 MB) → 200 com relatório, sem 413/5xx, rápido', async () => {
    const t0 = Date.now();
    const res = await importRaw({
      format: 'csv',
      trackId: trackA,
      content: '"'.repeat(5_000_000),
      dryRun: false,
    });
    expect(res.statusCode, res.body.slice(0, 500)).toBe(200);
    const rep = importReportSchema.parse(res.json());
    expect(rep.valid).toBe(false);
    expect(rep.created).toBe(0);
    expect(Date.now() - t0).toBeLessThan(15_000);
  }, 60_000);
});

// =====================================================================
// IMPORT JSON
// =====================================================================

describe('IMPORT JSON válido', () => {
  const m = marker();
  const optTerm = `${tok}optimp`;
  const tagA = fx.tag('impa');
  const tagB = fx.tag('impb');
  // Montado no beforeAll: os ids de tema (tA) só existem depois do beforeAll do arquivo.
  const buildItems = (): Item[] => [
    single(`${m} r1 single`, {
      options: [
        { textMd: 'a1', isCorrect: false },
        { textMd: `alternativa ${optTerm}`, isCorrect: true },
        { textMd: 'a3', isCorrect: false },
      ],
      topic: PATH_PF,
      tags: [tagA, tagB],
      explanationMd: 'explica r1',
      difficulty: 'hard',
      weight: 7,
      source: `Banca ${m}`,
      year: 2024,
    }),
    {
      type: 'multiple',
      statementMd: `${m} r2 multiple`,
      options: [
        { textMd: 'm1', isCorrect: true },
        { textMd: 'm2', isCorrect: false },
        { textMd: 'm3', isCorrect: true },
        { textMd: 'm4', isCorrect: false },
      ],
      // Nome único, sem acento e com caixa diferente: comparação via normalizeSearch.
      topic: `unico ${sfx.toUpperCase()}`,
      tags: [tagA],
    },
    { type: 'true_false', statementMd: `${m} r3 tf`, correctAnswer: false, topicId: tA.ramo1 },
    essay(`${m} r4 essay`, { answerMd: 'gabarito r4', explanationMd: '' }),
  ];
  let content = '';
  beforeAll(() => {
    expect(tA.ramo1).not.toBe('');
    content = jsonDoc(buildItems());
  });

  it('dryRun=true → 200, valid, total 4, created 0, NADA no banco, preview com os 4', async () => {
    const r = await imp('json', content, true);
    expect(r.dryRun).toBe(true);
    expect(r.valid).toBe(true);
    expect(r.total).toBe(4);
    expect(r.created).toBe(0);
    expect(r.errors).toEqual([]);
    expect(r.truncated).toBe(false);
    expect(await countM(m)).toBe(0);
    expect(r.preview.map((p) => p.row)).toEqual([1, 2, 3, 4]);
    expect(r.preview.map((p) => p.type)).toEqual(['single', 'multiple', 'true_false', 'essay']);
    expect(r.preview.map((p) => p.topicId)).toEqual([tA.filho, tA.unico, tA.ramo1, null]);
    expect(sorted(r.preview[0]!.tags)).toEqual(sorted([tagA, tagB]));
    expect(r.preview[3]!.tags).toEqual([]);
    expect(r.preview[0]!.preview).toContain('r1 single');
  });

  it('dryRun omitido → default true: nada gravado', async () => {
    const r = await imp('json', content);
    expect(r.dryRun).toBe(true);
    expect(r.valid).toBe(true);
    expect(r.created).toBe(0);
    expect(await countM(m)).toBe(0);
  });

  it('dryRun=false → created 4; opções, tags, tema, campos e true_false Verdadeiro/Falso corretos', async () => {
    const r = await imp('json', content, false);
    expect(r.dryRun).toBe(false);
    expect(r.valid).toBe(true);
    expect(r.created).toBe(4);
    expect(await countM(m)).toBe(4);

    const q1 = await oneBy(`${m} r1 `);
    expect(q1.type).toBe('single');
    expect(q1.statementMd).toBe(`${m} r1 single`);
    expect(optsOf(q1)).toEqual([
      ['a1', false],
      [`alternativa ${optTerm}`, true],
      ['a3', false],
    ]);
    expect(q1.topicId).toBe(tA.filho);
    expect(sorted(q1.tags)).toEqual(sorted([tagA, tagB]));
    expect([q1.explanationMd, q1.difficulty, q1.weight, q1.source, q1.year]).toEqual([
      'explica r1',
      'hard',
      7,
      `Banca ${m}`,
      2024,
    ]);
    expect(q1.noteId).toBeNull();
    expect(q1.version).toBe(1);
    expect(q1.preview).toContain('r1 single');

    const q2 = await oneBy(`${m} r2 `);
    expect(q2.type).toBe('multiple');
    expect(optsOf(q2)).toEqual([
      ['m1', true],
      ['m2', false],
      ['m3', true],
      ['m4', false],
    ]);
    expect(q2.topicId).toBe(tA.unico);
    expect(q2.difficulty).toBe('medium');
    expect(q2.weight).toBe(1);

    const q3 = await oneBy(`${m} r3 `);
    expect(q3.type).toBe('true_false');
    expect(q3.options.map((o) => [o.position, o.textMd, o.isCorrect])).toEqual([
      [0, 'Verdadeiro', false],
      [1, 'Falso', true],
    ]);
    expect(q3.topicId).toBe(tA.ramo1);

    const q4 = await oneBy(`${m} r4 `);
    expect(q4.type).toBe('essay');
    expect(q4.answerMd).toBe('gabarito r4');
    expect(q4.options).toEqual([]);
    expect(q4.topicId).toBeNull();
    expect(q4.tags).toEqual([]);
    expect(q4.source).toBeNull();
    expect(q4.year).toBeNull();

    // search_text/preview preenchidos pelo import (deriveQuestionFields em todo caminho de escrita).
    const s = await h.api('GET', `/search${qs({ q: optTerm, type: 'question' })}`);
    expect(s.statusCode, s.body).toBe(200);
    const hits = searchResponseSchema.parse(s.json()).items;
    expect(hits.map((i) => i.id)).toEqual([q1.id]);
    expect(hits[0]!.title).toBe(q1.preview);
    const s2 = await h.api('GET', `/search${qs({ q: `${m} r4`, type: 'question' })}`);
    expect(searchResponseSchema.parse(s2.json()).items.map((i) => i.id)).toEqual([q4.id]);
    // E a listagem/filtro de tags enxerga as importadas.
    const list = await h.api('GET', `/questions${qs({ tag: tagA, pageSize: 100 })}`);
    expect(sorted(questionsPageSchema.parse(list.json()).items.map((i) => i.id))).toEqual(
      sorted([q1.id, q2.id]),
    );
  });

  it('preview limitado às 20 primeiras (25 itens válidos, dry-run)', async () => {
    const mm = marker();
    const many = Array.from({ length: 25 }, (_, i) => essay(`${mm} p${i}`));
    const r = await imp('json', jsonDoc(many), true);
    expect(r.valid).toBe(true);
    expect(r.total).toBe(25);
    expect(r.preview).toHaveLength(20);
    expect(r.preview.map((p) => p.row)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await countM(mm)).toBe(0);
  });
});

describe('IMPORT: atomicidade', () => {
  it('3 itens com o 2º inválido (single com 2 corretas): valid false, erro na row 2, NADA gravado mesmo com dryRun=false', async () => {
    const m = marker();
    const items = [
      essay(`${m} ok1`),
      single(`${m} ruim`, {
        options: [
          { textMd: 'x', isCorrect: true },
          { textMd: 'y', isCorrect: true },
        ],
      }),
      essay(`${m} ok3`),
    ];
    const r = await imp('json', jsonDoc(items), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.total).toBe(3);
    const e = errsAt(r, 2);
    expect(e.length, JSON.stringify(r.errors)).toBeGreaterThan(0);
    expect(e[0]!.field).toBe('options');
    expect(e[0]!.code).toBe('invalid_options');
    expect(errsAt(r, 1)).toEqual([]);
    expect(errsAt(r, 3)).toEqual([]);
    expect(await countM(m)).toBe(0);

    // Corrigido (só os 2 válidos) → grava os 2.
    const ok = await imp('json', jsonDoc([items[0], items[2]]), false);
    expect(ok.valid).toBe(true);
    expect(ok.created).toBe(2);
    expect(await countM(m)).toBe(2);
  });

  it('erro só no ÚLTIMO item ainda impede gravar os anteriores', async () => {
    const m = marker();
    const items = [essay(`${m} a`), essay(`${m} b`), essay(`${m} c`, { weight: 101 })];
    const r = await imp('json', jsonDoc(items), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(errsAt(r, 3).map((e) => e.field)).toContain('weight');
    expect(await countM(m)).toBe(0);
  });
});

describe('IMPORT JSON: erros de item (row = índice+1)', () => {
  it('tipo inválido, weight 0, year 1800, opção vazia, tema inexistente, tema ambíguo: um erro por linha, nada gravado', async () => {
    const m = marker();
    const items: Item[] = [
      { ...essay(`${m} e1`), type: 'matching' },
      essay(`${m} e2`, { weight: 0 }),
      essay(`${m} e3`, { year: 1800 }),
      single(`${m} e4`, {
        options: [
          { textMd: '', isCorrect: true },
          { textMd: 'b', isCorrect: false },
        ],
      }),
      essay(`${m} e5`, { topic: `Inexistente ${sfx}` }),
      essay(`${m} e6`, { topic: DUP }),
      essay(`${m} e7 válido`),
      essay(`${m} e8`, { topic: `${RAMO1} > Inexistente ${sfx}` }),
      { type: 'true_false', statementMd: `${m} e9` },
      { type: 'essay', statementMd: `${m} e10` },
      single(`${m} e11`, { type: 'multiple' }), // multiple com 1 correta
      essay(`${m} e12`, { difficulty: 'insane' }),
      // Enunciado vazio: a fonte carrega o sfx para a limpeza achar caso vaze.
      essay('', { source: `src ${m}` }),
    ];
    const r = await imp('json', jsonDoc(items), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.total).toBe(items.length);
    expect(await countM(m)).toBe(0);
    for (const e of r.errors) expect(e.row).toBeGreaterThanOrEqual(1);

    expect(errsAt(r, 1).map((e) => e.field)).toContain('type');
    expect(errsAt(r, 2).map((e) => e.field)).toContain('weight');
    expect(errsAt(r, 3).map((e) => e.field)).toContain('year');
    expect(
      errsAt(r, 4).some((e) => /^option/.test(e.field ?? '')),
      JSON.stringify(errsAt(r, 4)),
    ).toBe(true);
    expect(errsAt(r, 5).map((e) => e.code)).toContain('topic_not_found');
    expect(errsAt(r, 6).map((e) => e.code)).toContain('topic_ambiguous');
    expect(errsAt(r, 7)).toEqual([]);
    expect(errsAt(r, 8).map((e) => e.code)).toContain('topic_not_found');
    expect(errsAt(r, 9).length).toBeGreaterThan(0);
    expect(errsAt(r, 10).length).toBeGreaterThan(0);
    expect(errsAt(r, 11).map((e) => e.code)).toContain('invalid_options');
    expect(errsAt(r, 12).map((e) => e.field)).toContain('difficulty');
    expect(errsAt(r, 13).map((e) => e.field)).toContain('statementMd');
  });

  it('caminho "Ramo1 > Dup" desambigua; caminho com caixa/acento diferentes resolve', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([
        essay(`${m} a`, { topic: `${RAMO1} > ${DUP}` }),
        essay(`${m} b`, { topic: `${RAMO2.toUpperCase()} > ${DUP.toLowerCase()}` }),
        essay(`${m} c`, { topic: `pai ${sfx} > filho ${sfx}` }),
        essay(`${m} d`, { topic: `  ${FILHO}  ` }),
      ]),
      true,
    );
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.preview.map((p) => p.topicId)).toEqual([tA.dup1, tA.dup2, tA.filho, tA.filho]);
  });

  it('caminho parcial que não começa na raiz não resolve ("Filho" só via nome único; "Dup > X" não existe)', async () => {
    const m = marker();
    const r = await imp('json', jsonDoc([essay(`${m} a`, { topic: `${DUP} > ${FILHO}` })]), true);
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain('topic_not_found');
  });

  it('tema de OUTRA trilha nunca é usado: só o nome (que existe só na trilha B) → topic_not_found', async () => {
    const m = marker();
    const r = await imp('json', jsonDoc([essay(`${m} a`, { topic: `Estrangeiro ${sfx}` })]), true);
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain('topic_not_found');
  });

  it('topicId da própria trilha vale (mesmo com `topic` apontando para outro tema)', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([essay(`${m} a`, { topicId: tA.unico, topic: PATH_PF })]),
      true,
    );
    expect(r.valid).toBe(true);
    expect(r.preview[0]!.topicId).toBe(tA.unico);
  });

  it('topicId de OUTRA trilha (ou inexistente) cai para `topic`', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([
        essay(`${m} a`, { topicId: tB.filho, topic: PATH_PF }),
        essay(`${m} b`, { topicId: randomUUID(), topic: UNICO }),
      ]),
      false,
    );
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(2);
    expect((await oneBy(`${m} a`)).topicId).toBe(tA.filho);
    expect((await oneBy(`${m} b`)).topicId).toBe(tA.unico);
  });

  it('topicId de OUTRA trilha sem `topic`: a questão NUNCA fica no tema estrangeiro', async () => {
    const m = marker();
    const r = await imp('json', jsonDoc([essay(`${m} a`, { topicId: tB.est })]), false);
    // ADR: "topicId vale se pertencer à trilha; senão cai para topic" — sem topic, fica sem tema.
    expect(r.preview[0]?.topicId ?? null).not.toBe(tB.est);
    if (r.valid) {
      expect(r.preview[0]!.topicId).toBeNull();
      expect((await oneBy(`${m} a`)).topicId).toBeNull();
    } else {
      expect(await countM(m)).toBe(0);
    }
  });

  it('erros acumulam e são limitados a 200 com truncated=true (JSON, 250 itens inválidos)', async () => {
    const m = marker();
    const bad = Array.from({ length: 250 }, (_, i) => essay(`${m} x${i}`, { weight: 0 }));
    const r = await imp('json', jsonDoc(bad), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.errors).toHaveLength(200);
    expect(r.truncated).toBe(true);
    expect(await countM(m)).toBe(0);
  });
});

describe('IMPORT JSON: erros de arquivo (row 0, sempre 200)', () => {
  it.each([
    ['JSON inválido', '{"version":1,'],
    ['texto solto', 'não é json'],
    ['vazio', ''],
  ])('%s → invalid_json', async (_n, content) => {
    expectFileError(await imp('json', content, false), 'invalid_json');
  });

  it("JSON profundamente aninhado ('['.repeat(100000)) → invalid_json, sem 5xx", async () => {
    const res = await importRaw({
      format: 'json',
      trackId: trackA,
      content: '['.repeat(100_000),
      dryRun: false,
    });
    expect(res.statusCode).toBe(200);
    expectFileError(importReportSchema.parse(res.json()), 'invalid_json');
  });

  it('JSON aninhado e fechado (100k níveis) também não derruba', async () => {
    const content = '['.repeat(100_000) + ']'.repeat(100_000);
    const res = await importRaw({ format: 'json', trackId: trackA, content, dryRun: false });
    expect(res.statusCode).toBe(200);
    expect(importReportSchema.parse(res.json()).valid).toBe(false);
  });

  it('version 2 → unsupported_version e nada gravado', async () => {
    const m = marker();
    const r = await imp('json', jsonDoc([essay(`${m} v2`)], 2), false);
    expectFileError(r, 'unsupported_version');
    expect(await countM(m)).toBe(0);
  });

  it.each([
    ['array na raiz', '[]'],
    ['null', 'null'],
    ['sem questions', '{"version":1,"exportedAt":"2024-01-01T00:00:00Z"}'],
    ['questions não-array', '{"version":1,"exportedAt":"2024-01-01T00:00:00Z","questions":{}}'],
    ['version string', '{"version":"1","questions":[]}'],
  ])('estrutura errada (%s) → 200, valid false, nada criado', async (_n, content) => {
    const r = await imp('json', content, false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('> 5000 itens → too_many_rows e NADA gravado', async () => {
    const m = marker();
    const many = Array.from({ length: 5001 }, (_, i) => ({
      type: 'essay',
      statementMd: `${m} n${i}`,
      answerMd: 'a',
    }));
    const r = await imp('json', jsonDoc(many), false);
    expectFileError(r, 'too_many_rows');
    expect(await countM(m)).toBe(0);
  }, 60_000);
});

// =====================================================================
// IMPORT CSV
// =====================================================================

describe('IMPORT CSV válido', () => {
  it('BOM + multilinha com vírgula/aspas + correct "1;3" + true_false Verdadeiro/falso; row = linha física', async () => {
    const m = marker();
    const tagA = fx.tag('csva');
    const tagB = fx.tag('csvb');
    const st1 = `${m} r1 primeira\nlinha 2, com vírgula e "aspas"\nlinha 3`;
    const rows: CsvRow[] = [
      {
        type: 'single',
        statement_md: st1,
        option1: 'a',
        option2: 'b, c',
        option3: 'd "q"',
        correct: '2',
        explanation_md: 'exp',
        difficulty: 'hard',
        weight: '4',
        topic: PATH_PF,
        source: 'Banca, X',
        year: '2021',
        tags: `${tagA};${tagB}`,
      },
      {
        type: 'multiple',
        statement_md: `${m} r2`,
        option1: 'm1',
        option2: 'm2',
        option3: 'm3',
        option4: 'm4',
        correct: '1;3',
        topic: `unico ${sfx}`,
      },
      { type: 'true_false', statement_md: `${m} r3`, correct: 'Verdadeiro', topic_id: tA.ramo1 },
      { type: 'true_false', statement_md: `${m} r4`, correct: 'falso' },
      { type: 'essay', statement_md: `${m} r5`, answer_md: 'modelo r5' },
    ];
    const content = csvDoc(rows);
    expect(content.startsWith('﻿')).toBe(true);

    const dry = await imp('csv', content, true);
    expect(dry.errors).toEqual([]);
    expect(dry.valid).toBe(true);
    expect(dry.total).toBe(5);
    expect(dry.created).toBe(0);
    // Cabeçalho = 1; o registro 1 ocupa as linhas 2..4 (dois \n dentro das aspas).
    expect(dry.preview.map((p) => p.row)).toEqual([2, 5, 6, 7, 8]);
    expect(dry.preview.map((p) => p.topicId)).toEqual([tA.filho, tA.unico, tA.ramo1, null, null]);
    expect(await countM(m)).toBe(0);

    const r = await imp('csv', content, false);
    expect(r.valid).toBe(true);
    expect(r.created).toBe(5);

    const q1 = await oneBy(`${m} r1 `);
    expect(q1.statementMd).toBe(st1);
    expect(optsOf(q1)).toEqual([
      ['a', false],
      ['b, c', true],
      ['d "q"', false],
    ]);
    expect([q1.explanationMd, q1.difficulty, q1.weight, q1.source, q1.year, q1.topicId]).toEqual([
      'exp',
      'hard',
      4,
      'Banca, X',
      2021,
      tA.filho,
    ]);
    expect(sorted(q1.tags)).toEqual(sorted([tagA, tagB]));

    const q2 = await oneBy(`${m} r2`);
    expect(optsOf(q2)).toEqual([
      ['m1', true],
      ['m2', false],
      ['m3', true],
      ['m4', false],
    ]);
    expect(q2.topicId).toBe(tA.unico);

    const q3 = await oneBy(`${m} r3`);
    expect(q3.options.map((o) => [o.textMd, o.isCorrect])).toEqual([
      ['Verdadeiro', true],
      ['Falso', false],
    ]);
    expect(q3.topicId).toBe(tA.ramo1);
    const q4 = await oneBy(`${m} r4`);
    expect(q4.options.map((o) => [o.textMd, o.isCorrect])).toEqual([
      ['Verdadeiro', false],
      ['Falso', true],
    ]);
    const q5 = await oneBy(`${m} r5`);
    expect(q5.type).toBe('essay');
    expect(q5.answerMd).toBe('modelo r5');
    expect(q5.options).toEqual([]);
    expect(q5.difficulty).toBe('medium');
    expect(q5.weight).toBe(1);
  });

  it("delimitador ';' detectado pelo cabeçalho (com '1;3' entre aspas)", async () => {
    const m = marker();
    const content = csvDoc(
      [
        {
          type: 'multiple',
          statement_md: `${m} a, com vírgula`,
          option1: 'x',
          option2: 'y',
          option3: 'z',
          correct: '1;3',
        },
        { type: 'true_false', statement_md: `${m} b`, correct: 'FALSE' },
        { type: 'true_false', statement_md: `${m} c`, correct: 'VERDADEIRO' },
      ],
      { delim: ';' },
    );
    const r = await imp('csv', content, false);
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(3);
    const a = await oneBy(`${m} a`);
    expect(a.statementMd).toBe(`${m} a, com vírgula`);
    expect(optsOf(a)).toEqual([
      ['x', true],
      ['y', false],
      ['z', true],
    ]);
    expect((await oneBy(`${m} b`)).options.map((o) => o.isCorrect)).toEqual([false, true]);
    expect((await oneBy(`${m} c`)).options.map((o) => o.isCorrect)).toEqual([true, false]);
  });

  it('sem BOM, campos sem aspas e quebra LF (RFC 4180 permite) → aceito', async () => {
    const m = marker();
    const row: CsvRow = { type: 'essay', statement_md: `${m} plano`, answer_md: 'modelo' };
    const content = [H.join(','), H.map((c) => row[c] ?? '').join(',')].join('\n') + '\n';
    const r = await imp('csv', content, true);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.total).toBe(1);
    expect(r.preview[0]!.row).toBe(2);
  });

  it('colunas em qualquer ordem', async () => {
    const m = marker();
    const header = [...H].reverse();
    const r = await imp(
      'csv',
      csvDoc(
        [{ type: 'single', statement_md: `${m} rev`, option1: 'p', option2: 'q', correct: '2' }],
        { header },
      ),
      false,
    );
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(1);
    expect(optsOf(await oneBy(`${m} rev`))).toEqual([
      ['p', false],
      ['q', true],
    ]);
  });

  it('5000 linhas (limite) em dry-run → valid, total 5000, preview 20, nada gravado', async () => {
    const m = marker();
    const rows = Array.from({ length: 5000 }, (_, i): CsvRow => ({
      type: 'essay',
      statement_md: `${m} l${i}`,
      answer_md: 'a',
    }));
    const r = await imp('csv', csvDoc(rows), true);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.total).toBe(5000);
    expect(r.preview).toHaveLength(20);
    expect(await countM(m)).toBe(0);
  }, 120_000);
});

describe('IMPORT CSV: erros', () => {
  it('erros acumulados em várias linhas, cada um na linha física certa (depois de campo multilinha)', async () => {
    const m = marker();
    const rows: CsvRow[] = [
      // linhas 2..4 (válido)
      { type: 'essay', statement_md: `${m} ok\nl3\nl4`, answer_md: 'a' },
      // linha 5: weight não numérico
      { type: 'essay', statement_md: `${m} w`, answer_md: 'a', weight: 'abc' },
      // linha 6: buraco nas opções (option2 vazia, option3 preenchida)
      {
        type: 'single',
        statement_md: `${m} gap`,
        option1: 'a',
        option2: '',
        option3: 'c',
        correct: '1',
      },
      // linha 7: tipo inválido
      { type: 'matching', statement_md: `${m} t`, answer_md: 'a' },
      // linha 8: multiple com 1 correta
      {
        type: 'multiple',
        statement_md: `${m} mu`,
        option1: 'a',
        option2: 'b',
        option3: 'c',
        correct: '1',
      },
      // linha 9: true_false com correct inválido
      { type: 'true_false', statement_md: `${m} tf`, correct: 'talvez' },
      // linha 10: essay sem answer_md
      { type: 'essay', statement_md: `${m} es` },
      // linha 11: tema inexistente
      { type: 'essay', statement_md: `${m} tn`, answer_md: 'a', topic: `Inexistente ${sfx}` },
      // linha 12: tema ambíguo
      { type: 'essay', statement_md: `${m} ta`, answer_md: 'a', topic: DUP },
      // linha 13: correct fora do intervalo
      { type: 'single', statement_md: `${m} co`, option1: 'a', option2: 'b', correct: '3' },
      // linha 14: year fora do intervalo
      { type: 'essay', statement_md: `${m} y`, answer_md: 'a', year: '1800' },
    ];
    const r = await imp('csv', csvDoc(rows), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.total).toBe(11);
    expect(await countM(m)).toBe(0);
    const dump = JSON.stringify(r.errors);

    expect(errsAt(r, 2), dump).toEqual([]);
    expect(errsAt(r, 3).concat(errsAt(r, 4)), dump).toEqual([]);
    expect(
      errsAt(r, 5).map((e) => e.field),
      dump,
    ).toContain('weight');
    const gap = errsAt(r, 6).find((e) => e.code === 'options_gap');
    expect(gap, dump).toBeDefined();
    expect(gap!.field).toBe('option3');
    expect(
      errsAt(r, 7).map((e) => e.field),
      dump,
    ).toContain('type');
    expect(
      errsAt(r, 8).map((e) => e.code),
      dump,
    ).toContain('invalid_options');
    expect(
      errsAt(r, 9).map((e) => e.field),
      dump,
    ).toContain('correct');
    expect(
      errsAt(r, 10).map((e) => e.field),
      dump,
    ).toContain('answer_md');
    expect(
      errsAt(r, 11).map((e) => e.code),
      dump,
    ).toContain('topic_not_found');
    expect(
      errsAt(r, 12).map((e) => e.code),
      dump,
    ).toContain('topic_ambiguous');
    expect(
      errsAt(r, 13).map((e) => e.field),
      dump,
    ).toContain('correct');
    expect(
      errsAt(r, 14).map((e) => e.field),
      dump,
    ).toContain('year');
  });

  it('limite de 200 erros com truncated=true (250 linhas inválidas)', async () => {
    const m = marker();
    const rows = Array.from({ length: 250 }, (_, i): CsvRow => ({
      type: 'x',
      statement_md: `${m} b${i}`,
    }));
    const r = await imp('csv', csvDoc(rows), false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(r.errors).toHaveLength(200);
    expect(r.truncated).toBe(true);
    // As primeiras 200 linhas de dados: 2..201.
    expect(r.errors[0]!.row).toBe(2);
    expect(await countM(m)).toBe(0);
  });

  it('aspa sem fechar → unterminated_quote, nada gravado', async () => {
    const m = marker();
    const content =
      csvDoc([{ type: 'essay', statement_md: `${m} ok`, answer_md: 'a' }]) +
      `"essay","${m} sem fim,a\r\n`;
    const r = await imp('csv', content, false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(codes(r)).toContain('unterminated_quote');
    expect(await countM(m)).toBe(0);
  });

  it('coluna desconhecida → unknown_column (field = nome)', async () => {
    const m = marker();
    const header = [...H, 'extra'];
    const r = await imp(
      'csv',
      csvDoc([{ type: 'essay', statement_md: `${m} u`, answer_md: 'a', extra: 'z' }], { header }),
      false,
    );
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    const e = r.errors.find((x) => x.code === 'unknown_column');
    expect(e, JSON.stringify(r.errors)).toBeDefined();
    expect(e!.field).toBe('extra');
    expect(await countM(m)).toBe(0);
  });

  it('coluna faltando → missing_column (field = nome)', async () => {
    const m = marker();
    const header = H.filter((c) => c !== 'tags');
    const r = await imp(
      'csv',
      csvDoc([{ type: 'essay', statement_md: `${m} mc`, answer_md: 'a' }], { header }),
      false,
    );
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    const e = r.errors.find((x) => x.code === 'missing_column');
    expect(e, JSON.stringify(r.errors)).toBeDefined();
    expect(e!.field).toBe('tags');
    expect(await countM(m)).toBe(0);
  });

  it('> 5000 linhas → too_many_rows e NADA gravado', async () => {
    const m = marker();
    const rows = Array.from({ length: 5001 }, (_, i): CsvRow => ({
      type: 'essay',
      statement_md: `${m} l${i}`,
      answer_md: 'a',
    }));
    const r = await imp('csv', csvDoc(rows), false);
    expectFileError(r, 'too_many_rows');
    expect(await countM(m)).toBe(0);
  }, 60_000);

  it('registro com milhares de células → erro (sem 5xx), nada gravado', async () => {
    const m = marker();
    const content = csvDoc([]) + `"essay","${m} wide","a"` + ',""'.repeat(5000) + '\r\n';
    const r = await imp('csv', content, false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
    expect(await countM(m)).toBe(0);
  });

  it('conteúdo vazio → 200, valid false, nada criado', async () => {
    const r = await imp('csv', '', false);
    expect(r.valid).toBe(false);
    expect(r.created).toBe(0);
  });
});

// =====================================================================
// Duplicatas
// =====================================================================

describe('duplicatas: aviso, nunca bloqueio', () => {
  it('mesmo enunciado 2x no arquivo → duplicate_in_file; valid e created não são afetados', async () => {
    const m = marker();
    const stmt = `${m} repetida`;
    const r = await imp('json', jsonDoc([essay(stmt), essay(`${m} outra`), essay(stmt)]), false);
    expect(r.valid).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(3);
    const w = r.warnings.filter((x) => x.code === 'duplicate_in_file');
    expect(w.length, JSON.stringify(r.warnings)).toBeGreaterThan(0);
    expect(w.map((x) => x.row)).toContain(3);
    for (const x of w) expect([1, 3]).toContain(x.row);
    expect(r.warnings.some((x) => x.row === 2)).toBe(false);
    expect(await countM(m)).toBe(3);
  });

  it('duplicata por normalização (caixa, acento, espaços) também é detectada no arquivo', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([essay(`${m} Ação  Rápida`), essay(`${m} acao rapida`)]),
      true,
    );
    expect(r.valid).toBe(true);
    expect(r.warnings.filter((x) => x.code === 'duplicate_in_file').map((x) => x.row)).toContain(2);
  });

  it('reimportar algo existente → duplicate_existing com o questionId; não bloqueia', async () => {
    const m = marker();
    const stmt = `${m} já existe`;
    const existing = await createQ({ type: 'essay', statementMd: stmt, answerMd: 'x' });
    const r = await imp('json', jsonDoc([essay(`${m} nova`), essay(stmt.toUpperCase())]), false);
    expect(r.valid).toBe(true);
    expect(r.created).toBe(2);
    const w = r.warnings.filter((x) => x.code === 'duplicate_existing');
    expect(w).toEqual([{ row: 2, code: 'duplicate_existing', questionId: existing.id }]);
    expect(await countM(m)).toBe(3);
  });

  it('questão deletada não conta como duplicate_existing (assumido: só ativas)', async () => {
    const m = marker();
    const stmt = `${m} apagada`;
    const q = await createQ({ type: 'essay', statementMd: stmt, answerMd: 'x' });
    expect((await h.api('DELETE', `/questions/${q.id}`)).statusCode).toBe(204);
    const r = await imp('json', jsonDoc([essay(stmt)]), true);
    expect(r.valid).toBe(true);
    expect(r.warnings.filter((x) => x.questionId === q.id)).toEqual([]);
  });

  it('CSV: duplicate_in_file usa a linha física', async () => {
    const m = marker();
    const row: CsvRow = { type: 'essay', statement_md: `${m} d`, answer_md: 'a' };
    const r = await imp('csv', csvDoc([row, row]), true);
    expect(r.valid).toBe(true);
    expect(r.warnings.filter((x) => x.code === 'duplicate_in_file').map((x) => x.row)).toContain(3);
  });
});

// =====================================================================
// EXPORT
// =====================================================================

describe('EXPORT', () => {
  const expTag = fx.tag('exp');
  const extraTag = fx.tag('extra');
  const m = marker();
  let e1: QuestionDetail; // single em Filho
  let e2: QuestionDetail; // multiple em Pai, com 1 opção soft-deletada
  let e3: QuestionDetail; // true_false em Único
  let e4: QuestionDetail; // essay sem tema
  let removedOpt = '';

  beforeAll(async () => {
    e1 = await createQ({
      type: 'single',
      statementMd: `${m} e1 single`,
      options: [
        { textMd: 'o1', isCorrect: false },
        { textMd: 'o2', isCorrect: true },
        { textMd: 'o3', isCorrect: false },
      ],
      explanationMd: 'exp1',
      difficulty: 'hard',
      weight: 5,
      source: 'src1',
      year: 2022,
      topicId: tA.filho,
      tags: [expTag, extraTag],
    });
    const mul = await createQ({
      type: 'multiple',
      statementMd: `${m} e2 multiple`,
      options: [
        { textMd: 'p1', isCorrect: true },
        { textMd: 'p2', isCorrect: false },
        { textMd: 'p3', isCorrect: true },
        { textMd: `removida ${m}`, isCorrect: false },
      ],
      topicId: tA.pai,
      tags: [expTag],
    });
    removedOpt = `removida ${m}`;
    const patch = await h.api('PATCH', `/questions/${mul.id}`, {
      options: mul.options
        .slice(0, 3)
        .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    expect(patch.statusCode, patch.body).toBe(200);
    e2 = questionDetailSchema.parse(patch.json());
    e3 = await createQ({
      type: 'true_false',
      statementMd: `${m} e3 tf`,
      correctAnswer: false,
      topicId: tA.unico,
      tags: [expTag],
    });
    e4 = await createQ({
      type: 'essay',
      statementMd: `${m} e4 essay`,
      answerMd: 'modelo4',
      tags: [expTag],
    });
    const dead = await createQ({
      type: 'essay',
      statementMd: `${m} e5 deletada`,
      answerMd: 'x',
      topicId: tA.filho,
      tags: [expTag],
    });
    expect((await h.api('DELETE', `/questions/${dead.id}`)).statusCode).toBe(204);
  }, 60_000);

  const byStmt = <T extends { statementMd: string }>(list: T[], needle: string): T | undefined =>
    list.find((q) => q.statementMd.includes(needle));

  it('JSON: headers, version 1, exportedAt, campos do ADR (sem id/noteId), deletada ausente', async () => {
    const res = await exportRaw({ format: 'json', tag: expTag });
    expect(res.statusCode, res.body.slice(0, 500)).toBe(200);
    expect(String(res.headers['content-type'])).toMatch(/^application\/json/);
    expectAttachment(res, 'json');

    const raw = JSON.parse(res.body) as ExportedJson['raw'];
    expect(raw.version).toBe(1);
    expectIso(raw.exportedAt);
    const doc = questionsExportJsonSchema.parse(raw);
    expect(sorted(doc.questions.map((q) => q.statementMd))).toEqual(
      sorted([e1.statementMd, e2.statementMd, e3.statementMd, e4.statementMd]),
    );
    expect(res.body).not.toContain('e5 deletada');

    const keys = [
      'type',
      'statementMd',
      'options',
      'correctAnswer',
      'answerMd',
      'explanationMd',
      'difficulty',
      'weight',
      'topicId',
      'topic',
      'source',
      'year',
      'tags',
    ];
    for (const q of raw.questions) {
      for (const k of keys) expect(q, k).toHaveProperty(k);
      expect(q).not.toHaveProperty('id');
      expect(q).not.toHaveProperty('noteId');
      for (const o of q.options as Array<Record<string, unknown>>) {
        expect(Object.keys(o).sort()).toEqual(['isCorrect', 'textMd']);
      }
    }
    // Nenhum id interno de questão/opção vaza.
    for (const id of [e1.id, e2.id, e3.id, e4.id, ...e1.options.map((o) => o.id)]) {
      expect(res.body).not.toContain(id);
    }

    const x1 = byStmt(doc.questions, 'e1 single')!;
    expect(x1.type).toBe('single');
    expect(x1.options).toEqual([
      { textMd: 'o1', isCorrect: false },
      { textMd: 'o2', isCorrect: true },
      { textMd: 'o3', isCorrect: false },
    ]);
    expect(x1.correctAnswer ?? null).toBeNull();
    expect(x1.answerMd ?? null).toBeNull();
    expect([x1.explanationMd, x1.difficulty, x1.weight, x1.source, x1.year]).toEqual([
      'exp1',
      'hard',
      5,
      'src1',
      2022,
    ]);
    expect(x1.topicId).toBe(tA.filho);
    expect(x1.topic).toBe(PATH_PF);
    expect(sorted(x1.tags)).toEqual(sorted([expTag, extraTag]));

    const x2 = byStmt(doc.questions, 'e2 multiple')!;
    expect(x2.options).toEqual([
      { textMd: 'p1', isCorrect: true },
      { textMd: 'p2', isCorrect: false },
      { textMd: 'p3', isCorrect: true },
    ]);
    expect(res.body).not.toContain(removedOpt);
    expect(x2.topic).toBe(PAI);
    expect(x2.topicId).toBe(tA.pai);

    const x3 = byStmt(doc.questions, 'e3 tf')!;
    expect(x3.type).toBe('true_false');
    expect(x3.correctAnswer).toBe(false);
    expect(x3.topic).toBe(UNICO);

    const x4 = byStmt(doc.questions, 'e4 essay')!;
    expect(x4.answerMd).toBe('modelo4');
    expect(x4.options).toEqual([]);
    expect(x4.topicId ?? null).toBeNull();
    expect(x4.topic ?? null).toBeNull();
    expect(x4.source ?? null).toBeNull();
    expect(x4.year ?? null).toBeNull();
  });

  it('format omitido → JSON', async () => {
    const res = await exportRaw({ tag: expTag });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['content-type'])).toMatch(/^application\/json/);
    expect(questionsExportJsonSchema.parse(JSON.parse(res.body)).questions).toHaveLength(4);
  });

  it('CSV: text/csv, BOM, cabeçalho = QUESTION_CSV_HEADER, CRLF, todos os campos entre aspas, conteúdo', async () => {
    const { res, header, rows } = await exportCsv({ tag: expTag });
    expect(String(res.headers['content-type'])).toMatch(/^text\/csv/);
    expectAttachment(res, 'csv');
    expect([...res.rawPayload.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(header).toEqual(H);
    expect(rows).toHaveLength(4);
    // Nenhum dado deste conjunto tem \n: todo \n do arquivo tem que vir de um CRLF.
    const body = res.body.slice(1);
    expect(body.endsWith('\r\n')).toBe(true);
    expect(/(^|[^\r])\n/.test(body)).toBe(false);
    // Todos os campos entre aspas: a primeira linha é exatamente o cabeçalho serializado.
    expect(body.startsWith(serializeCsvRow(H, ','))).toBe(true);
    expect(res.body).not.toContain('e5 deletada');
    expect(res.body).not.toContain(removedOpt);

    const r1 = rows.find((r) => r.statement_md!.includes('e1 single'))!;
    expect([r1.type, r1.option1, r1.option2, r1.option3, r1.option4, r1.correct]).toEqual([
      'single',
      'o1',
      'o2',
      'o3',
      '',
      '2',
    ]);
    expect([
      r1.explanation_md,
      r1.difficulty,
      r1.weight,
      r1.topic_id,
      r1.topic,
      r1.source,
      r1.year,
    ]).toEqual(['exp1', 'hard', '5', tA.filho, PATH_PF, 'src1', '2022']);
    expect(sorted(r1.tags!.split(';'))).toEqual(sorted([expTag, extraTag]));
    const r2 = rows.find((r) => r.statement_md!.includes('e2 multiple'))!;
    expect(r2.correct).toBe('1;3');
    expect(r2.option4).toBe('');
    const r3 = rows.find((r) => r.statement_md!.includes('e3 tf'))!;
    expect(['false', 'falso']).toContain(r3.correct!.toLowerCase());
    expect(r3.option1).toBe('');
    const r4 = rows.find((r) => r.statement_md!.includes('e4 essay'))!;
    expect([r4.answer_md, r4.correct, r4.topic, r4.topic_id]).toEqual(['modelo4', '', '', '']);
  });

  it('CSV com delimiter=; (Excel pt-BR)', async () => {
    const { res, header, rows } = await exportCsv({ tag: expTag }, ';');
    const body = res.body.slice(1);
    expect(detectDelimiter(body.slice(0, body.indexOf('\r\n')))).toBe(';');
    expect(body.startsWith(serializeCsvRow(H, ';'))).toBe(true);
    expect(header).toEqual(H);
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.statement_md!.includes('e2 multiple'))!.correct).toBe('1;3');
  });

  it('filtros: type, topicId (subárvore), trackId; combinados com tag', async () => {
    const stmts = async (p: Record<string, string>) =>
      sorted((await exportJson({ tag: expTag, ...p })).doc.questions.map((q) => q.statementMd));
    expect(await stmts({ type: 'essay' })).toEqual([e4.statementMd]);
    expect(await stmts({ type: 'true_false' })).toEqual([e3.statementMd]);
    expect(await stmts({ topicId: tA.pai })).toEqual(sorted([e1.statementMd, e2.statementMd]));
    expect(await stmts({ topicId: tA.filho })).toEqual([e1.statementMd]);
    expect(await stmts({ topicId: tA.unico })).toEqual([e3.statementMd]);
    expect(await stmts({ trackId: trackA })).toEqual(
      sorted([e1.statementMd, e2.statementMd, e3.statementMd]),
    );
    expect(await stmts({ trackId: trackB })).toEqual([]);
    expect(await stmts({ trackId: trackA, type: 'single' })).toEqual([e1.statementMd]);
    expect(await stmts({ tag: extraTag.toUpperCase() })).toEqual([e1.statementMd]);
    // Filtro de CSV também vale.
    const csv = await exportCsv({ tag: expTag, topicId: tA.pai });
    expect(sorted(csv.rows.map((r) => r.statement_md!))).toEqual(
      sorted([e1.statementMd, e2.statementMd]),
    );
  });

  it('export vazio: JSON com questions [] e CSV só com o cabeçalho', async () => {
    const never = fx.tag('nunca');
    const j = await exportJson({ tag: never });
    expect(j.doc.version).toBe(1);
    expect(j.doc.questions).toEqual([]);
    const c = await exportCsv({ tag: never });
    expect(c.header).toEqual(H);
    expect(c.rows).toEqual([]);
    expect(c.res.body).toBe('﻿' + serializeCsvRow(H, ','));
  });

  it.each([
    ['format inválido', 'format=xml'],
    ['delimiter inválido', 'format=csv&delimiter=%7C'],
    ['type inválido', 'type=matching'],
    ['topicId malformado', 'topicId=abc'],
    ['trackId malformado', 'trackId=abc'],
  ])('%s → 400', async (_n, query) => {
    const res = await h.api('GET', `/questions/export?${query}`);
    expect(res.statusCode, res.body).toBe(400);
  });

  it('450 questões (> 2 lotes de 200, mesmo created_at): vêm todas, sem duplicar nem faltar (JSON e CSV)', async () => {
    const mm = marker();
    const bulkTag = fx.tag('bulk');
    const items = Array.from({ length: 450 }, (_, i) =>
      essay(`${mm} b${String(i).padStart(3, '0')}`, { tags: [bulkTag] }),
    );
    const r = await imp('json', jsonDoc(items), false);
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(450);
    const expected = sorted(items.map((i) => i.statementMd as string));

    const j = await exportJson({ tag: bulkTag });
    const got = j.doc.questions.map((q) => q.statementMd);
    expect(got).toHaveLength(450);
    expect(new Set(got).size).toBe(450);
    expect(sorted(got)).toEqual(expected);

    const c = await exportCsv({ tag: bulkTag });
    const gotCsv = c.rows.map((row) => row.statement_md!);
    expect(gotCsv).toHaveLength(450);
    expect(sorted(gotCsv)).toEqual(expected);
  }, 120_000);
});

// =====================================================================
// Injeção de fórmula e ida e volta
// =====================================================================

describe('injeção de fórmula (CSV)', () => {
  it("export prefixa '=+-@ com ' e o import remove: ida e volta intacta", async () => {
    const m = marker();
    const injTag = fx.tag('inj');
    const orig = await createQ({
      type: 'single',
      statementMd: `=SUM(A1) ${m}`,
      options: [
        { textMd: '- item', isCorrect: false },
        { textMd: '+1', isCorrect: false },
        { textMd: '@user', isCorrect: false },
        { textMd: "'apostrofo", isCorrect: true },
      ],
      explanationMd: '-1 negativo',
      source: `=HYPERLINK("x") ${m}`,
      tags: [injTag],
    });
    const { res, rows } = await exportCsv({ tag: injTag });
    expect(res.body).toContain(`"'=SUM(A1) ${m}"`);
    expect(res.body).toContain(`"'- item"`);
    expect(res.body).toContain(`"'+1"`);
    expect(res.body).toContain(`"'@user"`);
    expect(res.body).toContain(`"'-1 negativo"`);
    expect(res.body).not.toContain(`"=SUM(A1)`);
    expect(rows).toHaveLength(1);

    const back = await imp('csv', res.body, false);
    expect(back.errors).toEqual([]);
    expect(back.valid).toBe(true);
    expect(back.created).toBe(1);
    expect(back.warnings.map((w) => [w.code, w.questionId])).toContainEqual([
      'duplicate_existing',
      orig.id,
    ]);

    const copy = await oneBy(m, [orig.id]);
    expect(copy.id).not.toBe(orig.id);
    expect(copy.statementMd).toBe(orig.statementMd);
    expect(optsOf(copy)).toEqual(optsOf(orig));
    expect(copy.explanationMd).toBe('-1 negativo');
    expect(copy.source).toBe(orig.source);
  });
});

describe('IDA E VOLTA (export → import numa segunda trilha)', () => {
  async function makeSet(tagName: string): Promise<QuestionDetail[]> {
    const m = marker();
    const q1 = await createQ({
      type: 'single',
      statementMd: `${m} rt1\n"citação", vírgula; ponto-e-vírgula`,
      options: [
        { textMd: 'x, y', isCorrect: false },
        { textMd: 'linha\nquebrada', isCorrect: true },
      ],
      explanationMd: 'explicação **md**',
      difficulty: 'easy',
      weight: 9,
      source: `Fonte ${m}`,
      year: 1999,
      topicId: tA.filho,
      tags: [tagName, fx.tag('rtx')],
    });
    const mu = await createQ({
      type: 'multiple',
      statementMd: `${m} rt2`,
      options: [
        { textMd: 'k1', isCorrect: true },
        { textMd: 'k2', isCorrect: true },
        { textMd: 'k3', isCorrect: false },
        { textMd: 'sai', isCorrect: false },
      ],
      topicId: tA.pai,
      tags: [tagName],
    });
    const patched = await h.api('PATCH', `/questions/${mu.id}`, {
      options: mu.options
        .slice(0, 3)
        .map((o) => ({ id: o.id, textMd: o.textMd, isCorrect: o.isCorrect })),
    });
    expect(patched.statusCode, patched.body).toBe(200);
    const q2 = questionDetailSchema.parse(patched.json());
    const q3 = await createQ({
      type: 'true_false',
      statementMd: `${m} rt3`,
      correctAnswer: true,
      topicId: tA.unico,
      tags: [tagName],
    });
    const q4 = await createQ({
      type: 'essay',
      statementMd: `${m} rt4`,
      answerMd: 'gabarito\ncom linhas',
      difficulty: 'hard',
      tags: [tagName],
    });
    return [q1, q2, q3, q4];
  }

  const topicMap = (): Record<string, string> => ({
    [tA.filho]: tB.filho,
    [tA.pai]: tB.pai,
    [tA.unico]: tB.unico,
  });

  async function checkRoundtrip(
    tagName: string,
    originals: QuestionDetail[],
    r: ImportReport,
  ): Promise<void> {
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.created).toBe(originals.length);
    // Mesmos enunciados já existem: avisos, não bloqueio.
    const dupIds = r.warnings
      .filter((w) => w.code === 'duplicate_existing')
      .map((w) => w.questionId);
    expect(sorted(dupIds.filter((x): x is string => x !== null))).toEqual(
      sorted(originals.map((o) => o.id)),
    );

    const list = await h.api('GET', `/questions${qs({ tag: tagName, pageSize: 100 })}`);
    const page = questionsPageSchema.parse(list.json());
    const origIds = new Set(originals.map((o) => o.id));
    const copies = await Promise.all(
      page.items.filter((i) => !origIds.has(i.id)).map((i) => getQ(i.id)),
    );
    for (const c of copies) questionIds.add(c.id);
    expect(copies).toHaveLength(originals.length);

    const map = topicMap();
    for (const o of originals) {
      const c = copies.find((x) => x.statementMd === o.statementMd);
      expect(c, o.statementMd).toBeDefined();
      expect(c!.id).not.toBe(o.id);
      expect(c!.type).toBe(o.type);
      expect(optsOf(c!)).toEqual(optsOf(o));
      expect(c!.options.map((x) => x.id).some((id) => o.options.some((y) => y.id === id))).toBe(
        false,
      );
      expect([c!.answerMd, c!.explanationMd, c!.difficulty, c!.weight, c!.source, c!.year]).toEqual(
        [o.answerMd, o.explanationMd, o.difficulty, o.weight, o.source, o.year],
      );
      expect(sorted(c!.tags)).toEqual(sorted(o.tags));
      expect(c!.version).toBe(1);
      // topicId da trilha A não pertence à B → cai para o caminho, que existe na B com os mesmos nomes.
      expect(c!.topicId).toBe(o.topicId === null ? null : map[o.topicId]);
    }
  }

  it('JSON: mesmas questões, ids diferentes, temas resolvidos pelo caminho na trilha B', async () => {
    const tagName = fx.tag('rtj');
    const originals = await makeSet(tagName);
    const ex = await exportRaw({ format: 'json', tag: tagName });
    expect(ex.statusCode).toBe(200);
    const r = await imp('json', ex.body, false, trackB);
    await checkRoundtrip(tagName, originals, r);
  }, 60_000);

  it('CSV: mesmas questões, ids diferentes, temas resolvidos pelo caminho na trilha B', async () => {
    const tagName = fx.tag('rtc');
    const originals = await makeSet(tagName);
    const ex = await exportRaw({ format: 'csv', tag: tagName });
    expect(ex.statusCode).toBe(200);
    const r = await imp('csv', ex.body, false, trackB);
    await checkRoundtrip(tagName, originals, r);
  }, 60_000);

  it('CSV com delimiter=; também faz ida e volta', async () => {
    const tagName = fx.tag('rts');
    const originals = await makeSet(tagName);
    const ex = await exportRaw({ format: 'csv', tag: tagName, delimiter: ';' });
    expect(ex.statusCode).toBe(200);
    const r = await imp('csv', ex.body, false, trackB);
    await checkRoundtrip(tagName, originals, r);
  }, 60_000);
});

// =====================================================================
// Rate limit (app próprio: o store em memória não contamina os outros testes)
// =====================================================================

describe('rate limit do import (10/min)', () => {
  let rl: FastifyInstance | undefined;
  const email = `t_rl_${randomUUID().slice(0, 8)}@teste.local`;

  afterAll(async () => {
    await rl?.close();
    const owner = await h?.prisma.user.findUnique({ where: { email } });
    if (owner) await deleteTestUser(h.prisma, owner.id);
  });

  it('11 requisições rápidas do mesmo cliente → a 11ª dá 429; nada gravado', async () => {
    const password = `pw-${randomUUID()}`;
    await h.prisma.user.create({ data: { email, displayName: 'RL', passwordHash: await hash(password) } });
    rl = await buildApp(config, { prisma: createPrisma(config) });
    await rl.ready();
    const ip = '192.0.2.77';
    const login = await rl.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
      remoteAddress: '192.0.2.78',
    });
    expect(login.statusCode).toBe(200);
    const c = login.cookies.find((x) => x.name === 'cortex_session');
    expect(c).toBeDefined();
    const cookie = `cortex_session=${encodeURIComponent(c!.value)}`;

    // Esta conta é outra pessoa: precisa da própria trilha (a de `h` é invisível para ela).
    const own = await rl.inject({
      method: 'POST',
      url: '/api/v1/tracks',
      payload: { name: `rl-${randomUUID()}` },
      remoteAddress: '192.0.2.79',
      headers: { cookie },
    });
    expect(own.statusCode).toBe(201);
    const m = marker();
    const payload = {
      format: 'json',
      trackId: own.json().id as string,
      content: jsonDoc([essay(`${m} rl`)]),
      dryRun: true,
    };
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await rl.inject({
        method: 'POST',
        url: '/api/v1/questions/import',
        payload,
        remoteAddress: ip,
        headers: { cookie },
      });
      statuses.push(res.statusCode);
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses[10]).toBe(429);
    expect(await countM(m)).toBe(0);
  }, 60_000);
});
