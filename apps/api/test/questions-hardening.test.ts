import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  QUESTION_CSV_HEADER,
  importReportSchema,
  normalizeSearch,
  questionDetailSchema,
  searchResponseSchema,
  serializeCsvRow,
  topicSchema,
} from '@cortex/shared';
import type { ImportReport, QuestionDetail } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures } from './helpers/fixtures.js';

// Contrato: docs/adr/0003-mvp2.md (Edição com tentativas, API → Import/export, ImportReport, Busca)
// + endurecimento: busca com q que normaliza para vazio nunca 5xx; PATCH concorrente de opções
// atômico; importação com mutex (409 import_in_progress); erros de tema com field por formato;
// preview[].tags normalizado.
// Banco de dev com dados reais: todo enunciado carrega fx.sfx e o afterAll só apaga o que criou.

let h: Harness;
const fx = new Fixtures(() => h);
const sfx = fx.sfx;
const questionIds = new Set<string>();

let track = '';
let ramo1 = '';
let ramo2 = '';
const DUP = `Dup ${sfx}`;

async function mkNamedTopic(trackId: string, name: string, parentId?: string): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, parentId, name });
  expect([200, 201], res.body).toContain(res.statusCode);
  return topicSchema.parse(res.json()).id;
}

beforeAll(async () => {
  h = await setupHarness();
  track = await fx.mkTrack();
  ramo1 = await mkNamedTopic(track, `Ramo1 ${sfx}`);
  ramo2 = await mkNamedTopic(track, `Ramo2 ${sfx}`);
  await mkNamedTopic(track, DUP, ramo1);
  await mkNamedTopic(track, DUP, ramo2);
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
  await fx.cleanup();
  await h.close();
}, 180_000);

// ---------- helpers ----------

type Body = Record<string, unknown>;
type Item = Record<string, unknown>;

const marker = (): string => `${sfx}-${randomUUID().slice(0, 8)}`;

const jsonDoc = (questions: unknown[]): string =>
  JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), questions });

const H: string[] = [...QUESTION_CSV_HEADER];
function csvDoc(rows: Array<Partial<Record<string, string>>>, bom = true): string {
  const body = rows.map((r) => serializeCsvRow(H.map((c) => r[c] ?? ''), ',')).join('');
  return (bom ? '﻿' : '') + serializeCsvRow(H, ',') + body;
}

const essay = (stmt: string, extra: Item = {}): Item => ({
  type: 'essay',
  statementMd: stmt,
  answerMd: 'modelo',
  ...extra,
});

function importRaw(payload: Body): Promise<LightMyRequestResponse> {
  return h.api('POST', '/questions/import', payload);
}

async function imp(
  format: 'json' | 'csv',
  content: string,
  dryRun: boolean,
): Promise<ImportReport> {
  const res = await importRaw({ format, trackId: track, content, dryRun });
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

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', payload);
  expect(res.statusCode, res.body).toBe(201);
  const q = questionDetailSchema.parse(res.json());
  questionIds.add(q.id);
  return q;
}

const errorOf = (res: LightMyRequestResponse): unknown => {
  try {
    return (res.json() as { error?: unknown }).error;
  } catch {
    return undefined;
  }
};

// =====================================================================
// Busca com q que normaliza para vazio
// =====================================================================

describe('GET /search com q que normaliza para vazio', () => {
  const queries: Array<[string, string]> = [
    ['dois diacríticos combinantes (U+0301 ×2)', '́́'],
    ['diacrítico, espaço, diacrítico', '́ ́'],
    ['dois caracteres de largura zero (U+200B ×2)', '​​'],
  ];
  const types = ['question', 'all', 'note', 'card'] as const;
  const cases = queries.flatMap(([label, q]) => types.map((t) => [label, t, q] as const));

  it.each(cases)('%s, type=%s → 200 vazio (ou 400), nunca 5xx', async (_l, type, q) => {
    const res = await h.api('GET', `/search?q=${encodeURIComponent(q)}&type=${type}`);
    expect(res.statusCode, res.body.slice(0, 500)).toBeLessThan(500);
    expect([200, 400], res.body.slice(0, 500)).toContain(res.statusCode);
    if (res.statusCode !== 200) return;
    const body = searchResponseSchema.parse(res.json());
    // Só exigimos lista vazia quando a normalização zera o termo; um termo não vazio (ex.: ZWSP,
    // se normalizeSearch não o remover) pode legitimamente casar com dados reais do banco.
    if (normalizeSearch(q) === '') {
      expect(body.items).toEqual([]);
      expect(body.hasMore).toBe(false);
    }
  });

  it('a request em %CC%81%CC%81 literal (sem encodeURIComponent) também não dá 5xx', async () => {
    for (const type of types) {
      const res = await h.api('GET', `/search?q=%CC%81%CC%81&type=${type}`);
      expect([200, 400], `${type}: ${res.body.slice(0, 300)}`).toContain(res.statusCode);
      if (res.statusCode === 200) {
        const body = searchResponseSchema.parse(res.json());
        expect(body.items).toEqual([]);
        expect(body.hasMore).toBe(false);
      }
    }
  });
});

// =====================================================================
// Corrida de PATCH nas opções
// =====================================================================

type OptIn = { id?: string; textMd: string; isCorrect: boolean };
type Kind = 'single' | 'multiple';

/**
 * 3 conjuntos de opções válidos isoladamente para o tipo. Só reaproveitam os 2 ids "núcleo" (que
 * nenhum PATCH remove), então nenhum PATCH pode referenciar um id que outro acabou de apagar:
 * 400 aqui seria bug. Toda opção que não é núcleo é removida por qualquer PATCH que vença.
 */
function variants(kind: Kind, core: [string, string], round: number): OptIn[][] {
  const n = (k: number, j: number, isCorrect: boolean): OptIn => ({
    textMd: `r${round} p${k} n${j} ${sfx}`,
    isCorrect,
  });
  const c = (i: 0 | 1, isCorrect: boolean): OptIn => ({
    id: core[i],
    textMd: `core${i}`,
    isCorrect,
  });
  if (kind === 'single') {
    return [
      [c(0, true), c(1, false), n(0, 0, false)],
      [c(0, false), c(1, true), n(1, 0, false), n(1, 1, false)],
      [c(0, false), c(1, false), n(2, 0, true), n(2, 1, false), n(2, 2, false)],
    ];
  }
  return [
    [c(0, true), c(1, true), n(0, 0, false)],
    [c(0, true), c(1, false), n(1, 0, true), n(1, 1, false)],
    [c(0, false), c(1, false), n(2, 0, true), n(2, 1, true), n(2, 2, false)],
  ];
}

const sig = (opts: Array<{ textMd: string; isCorrect: boolean }>): string =>
  opts
    .map((o) => `${o.textMd}|${o.isCorrect ? 1 : 0}`)
    .sort()
    .join('\n');

function expectTypeInvariants(kind: Kind, q: QuestionDetail): void {
  const n = q.options.length;
  expect(n).toBeGreaterThanOrEqual(2);
  expect(n).toBeLessThanOrEqual(10);
  const positions = q.options.map((o) => o.position);
  expect(new Set(positions).size, JSON.stringify(positions)).toBe(n);
  expect(new Set(q.options.map((o) => o.id)).size).toBe(n);
  const correct = q.options.filter((o) => o.isCorrect).length;
  if (kind === 'single') expect(correct).toBe(1);
  else {
    expect(correct).toBeGreaterThanOrEqual(2);
    expect(correct).toBeLessThanOrEqual(n - 1);
  }
}

async function expectDbMatches(q: QuestionDetail): Promise<void> {
  const rows = await h.prisma.questionOption.findMany({
    where: { questionId: q.id, deletedAt: null },
    select: { id: true, position: true, textMd: true, isCorrect: true },
  });
  const norm = (a: Array<{ id: string; position: number; textMd: string; isCorrect: boolean }>) =>
    a
      .map((o) => ({ id: o.id.toLowerCase(), position: o.position, textMd: o.textMd, isCorrect: o.isCorrect }))
      .sort((x, y) => x.id.localeCompare(y.id));
  expect(norm(rows)).toEqual(norm(q.options));
}

describe('PATCH concorrente de opções', () => {
  const ROUNDS = 20;

  it.each(['single', 'multiple'] as const)(
    '%s: 20 rodadas × 3 PATCHes concorrentes → estado sempre válido, igual a um vencedor, sem 5xx',
    async (kind) => {
      const initial: OptIn[] =
        kind === 'single'
          ? [
              { textMd: 'core0', isCorrect: false },
              { textMd: 'core1', isCorrect: true },
              { textMd: `ini2 ${sfx}`, isCorrect: false },
              { textMd: `ini3 ${sfx}`, isCorrect: false },
            ]
          : [
              { textMd: 'core0', isCorrect: true },
              { textMd: 'core1', isCorrect: false },
              { textMd: `ini2 ${sfx}`, isCorrect: true },
              { textMd: `ini3 ${sfx}`, isCorrect: false },
            ];
      const created = await createQ({
        type: kind,
        statementMd: `corrida ${kind} ${marker()}`,
        options: initial,
      });
      const byText = new Map(created.options.map((o) => [o.textMd, o.id]));
      const core: [string, string] = [byText.get('core0')!, byText.get('core1')!];
      expect(core[0]).toBeDefined();
      expect(core[1]).toBeDefined();

      let prev = await getQ(created.id);
      expectTypeInvariants(kind, prev);

      for (let round = 0; round < ROUNDS; round++) {
        const sets = variants(kind, core, round);
        const responses = await Promise.all(
          sets.map((options) => h.api('PATCH', `/questions/${created.id}`, { options })),
        );

        const winners: string[] = [];
        for (let k = 0; k < responses.length; k++) {
          const res = responses[k]!;
          const ctx = `rodada ${round} patch ${k}: ${res.statusCode} ${res.body.slice(0, 300)}`;
          expect(res.statusCode, ctx).toBeLessThan(500);
          expect([200, 409], ctx).toContain(res.statusCode);
          if (res.statusCode === 409) {
            expect(errorOf(res), ctx).toBe('question_conflict');
            continue;
          }
          const body = questionDetailSchema.parse(res.json());
          // A resposta 200 reflete exatamente o conjunto pedido por este PATCH (lida na mesma
          // transação travada, sem leitura rasgada entre dois commits).
          expectTypeInvariants(kind, body);
          expect(sig(body.options), ctx).toBe(sig(sets[k]!));
          expect(body.version, ctx).toBeGreaterThan(prev.version);
          winners.push(sig(sets[k]!));
        }

        const now = await getQ(created.id);
        const ctx = `rodada ${round}: ${JSON.stringify(now.options)}`;
        expectTypeInvariants(kind, now);
        await expectDbMatches(now);
        expect(now.version, ctx).toBeGreaterThanOrEqual(prev.version);
        if (winners.length > 0) {
          // Sem mistura: o estado final é exatamente o de um dos PATCHes que responderam 200.
          expect(winners, ctx).toContain(sig(now.options));
          // Cada PATCH vencedor muda o conjunto de opções ativas → version++ (sem lost update).
          expect(now.version, ctx).toBe(prev.version + winners.length);
          // Os núcleos nunca são removidos e mantêm o id.
          const ids = now.options.map((o) => o.id);
          expect(ids, ctx).toContain(core[0]);
          expect(ids, ctx).toContain(core[1]);
        } else {
          expect(sig(now.options), ctx).toBe(sig(prev.options));
          expect(now.version, ctx).toBe(prev.version);
        }
        prev = now;
      }
    },
    180_000,
  );
});

// =====================================================================
// Mutex da importação
// =====================================================================

describe('mutex da importação', () => {
  const BIG = 2000;
  // Todas as importações criam a MESMA tag nova: sem o mutex, elas disputam o unique de `tags`
  // dentro da transação e uma delas responde 500 (foi assim que o mutante sobreviveu antes).
  const bigDoc = (m: string, k: number, tag: string): string =>
    jsonDoc(Array.from({ length: BIG }, (_, i) => essay(`${m} imp${k} i${i}`, { tags: [tag] })));

  function expectImportStatus(res: LightMyRequestResponse, ctx: string): void {
    expect(res.statusCode, `${ctx}: ${res.body.slice(0, 500)}`).toBeLessThan(500);
    expect([200, 409], `${ctx}: ${res.body.slice(0, 500)}`).toContain(res.statusCode);
    if (res.statusCode === 409) expect(res.json()).toEqual({ error: 'import_in_progress' });
  }

  it(
    '3 imports concorrentes de 2.000 itens → 200 ou 409 import_in_progress; gravado = 2.000 × nº de 200; depois libera',
    async () => {
      const m = marker();
      const sharedTag = `mx-${m}`.toLowerCase();
      const docs = [0, 1, 2].map((k) => bigDoc(m, k, sharedTag));
      const responses = await Promise.all(
        docs.map((content) => importRaw({ format: 'json', trackId: track, content, dryRun: false })),
      );
      let ok = 0;
      for (let k = 0; k < responses.length; k++) {
        const res = responses[k]!;
        expectImportStatus(res, `import ${k}`);
        if (res.statusCode === 200) {
          const rep = importReportSchema.parse(res.json());
          expect(rep.valid, JSON.stringify(rep.errors.slice(0, 5))).toBe(true);
          expect(rep.dryRun).toBe(false);
          expect(rep.created).toBe(BIG);
          ok++;
          // Tudo ou nada por import: as 2.000 deste arquivo estão lá.
          expect(await countM(`${m} imp${k} `)).toBe(BIG);
        } else {
          expect(await countM(`${m} imp${k} `)).toBe(0);
        }
      }
      expect(ok).toBeGreaterThanOrEqual(1);
      expect(await countM(m)).toBe(BIG * ok);

      // Mutex liberado: um import novo logo em seguida responde 200.
      const m2 = marker();
      const after = await imp('json', jsonDoc([essay(`${m2} depois`)]), false);
      expect(after.created).toBe(1);
      expect(await countM(m2)).toBe(1);
    },
    300_000,
  );

  it('import com erro de validação libera o mutex (o seguinte grava)', async () => {
    const m = marker();
    const bad = await imp('json', jsonDoc([essay(`${m} ruim`, { weight: 0 })]), false);
    expect(bad.valid).toBe(false);
    expect(bad.created).toBe(0);
    expect(await countM(m)).toBe(0);

    const good = await imp('json', jsonDoc([essay(`${m} bom`)]), false);
    expect(good.created).toBe(1);
    expect(await countM(m)).toBe(1);
  }, 60_000);

  it('JSON inválido e trilha inexistente também liberam o mutex', async () => {
    const m = marker();
    const r1 = await imp('json', '{ nao é json', false);
    expect(r1.valid).toBe(false);
    expect(r1.errors.map((e) => e.code)).toContain('invalid_json');

    const r2 = await importRaw({
      format: 'json',
      trackId: randomUUID(),
      content: jsonDoc([essay(`${m} sem trilha`)]),
      dryRun: false,
    });
    expect(r2.statusCode, r2.body).toBe(404);

    const good = await imp('json', jsonDoc([essay(`${m} ok`)]), false);
    expect(good.created).toBe(1);
    expect(await countM(m)).toBe(1);
  }, 60_000);

  it('dry-run concorrente a um import real → cada um 200 ou 409; dry-run nunca grava', async () => {
    const m = marker();
    const [real, dry] = await Promise.all([
      importRaw({ format: 'json', trackId: track, content: bigDoc(m, 0, `mx-${m}`.toLowerCase()), dryRun: false }),
      importRaw({
        format: 'json',
        trackId: track,
        content: jsonDoc([essay(`${m} dry`)]),
        dryRun: true,
      }),
    ]);
    expectImportStatus(real!, 'real');
    expectImportStatus(dry!, 'dry');
    if (dry!.statusCode === 200) {
      const rep = importReportSchema.parse(dry!.json());
      expect(rep.dryRun).toBe(true);
      expect(rep.created).toBe(0);
    }
    expect(await countM(`${m} dry`)).toBe(0);
    expect(await countM(`${m} imp0 `)).toBe(real!.statusCode === 200 ? BIG : 0);

    const m2 = marker();
    expect((await imp('json', jsonDoc([essay(`${m2} depois`)]), false)).created).toBe(1);
  }, 300_000);
});

// =====================================================================
// Tamanho, erros de tema, tags do preview, BOM
// =====================================================================

describe('content acima do limite', () => {
  it('5.000.001 chars → 400 (validação do request, sem código file_too_large) e nada gravado', async () => {
    const m = marker();
    const base = jsonDoc([essay(`grande ${m}`)]);
    const over = base + ' '.repeat(5_000_001 - base.length);
    expect(over).toHaveLength(5_000_001);
    const res = await importRaw({ format: 'json', trackId: track, content: over, dryRun: false });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain('file_too_large');
    expect(await countM(m)).toBe(0);
  }, 60_000);
});

describe('erros de tema: field por formato (nome → topic; id → topicId / topic_id)', () => {
  it('JSON: topic_not_found e topic_ambiguous com field "topicId"', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([
        essay(`${m} a`, { topic: `Inexistente ${sfx}` }),
        essay(`${m} b`, { topic: DUP }),
      ]),
      true,
    );
    expect(r.valid).toBe(false);
    const e1 = r.errors.find((e) => e.row === 1 && e.code === 'topic_not_found');
    const e2 = r.errors.find((e) => e.row === 2 && e.code === 'topic_ambiguous');
    expect(e1, JSON.stringify(r.errors)).toBeDefined();
    expect(e2, JSON.stringify(r.errors)).toBeDefined();
    // O campo que falhou é `topic` (o nome informado), em ambos os formatos.
    expect(e1!.field).toBe('topic');
    expect(e2!.field).toBe('topic');
  });

  it('JSON: topicId desconhecido SEM nome → field "topicId"', async () => {
    const m = marker();
    const r = await imp('json', jsonDoc([essay(`${m} a`, { topicId: randomUUID() })]), true);
    expect(r.valid).toBe(false);
    const e = r.errors.find((x) => x.row === 1 && x.code === 'topic_not_found');
    expect(e, JSON.stringify(r.errors)).toBeDefined();
    expect(e!.field).toBe('topicId');
  });

  it('CSV: topic_not_found e topic_ambiguous com field "topic_id"', async () => {
    const m = marker();
    const r = await imp(
      'csv',
      csvDoc([
        { type: 'essay', statement_md: `${m} a`, answer_md: 'x', topic: `Inexistente ${sfx}` },
        { type: 'essay', statement_md: `${m} b`, answer_md: 'x', topic: DUP },
      ]),
      true,
    );
    expect(r.valid).toBe(false);
    // CSV: row = linha física (cabeçalho = 1).
    const e1 = r.errors.find((e) => e.row === 2 && e.code === 'topic_not_found');
    const e2 = r.errors.find((e) => e.row === 3 && e.code === 'topic_ambiguous');
    expect(e1, JSON.stringify(r.errors)).toBeDefined();
    expect(e2, JSON.stringify(r.errors)).toBeDefined();
    expect(e1!.field).toBe('topic');
    expect(e2!.field).toBe('topic');
  });

  it('CSV: topic_id desconhecido SEM nome → field "topic_id"', async () => {
    const m = marker();
    const r = await imp(
      'csv',
      csvDoc([{ type: 'essay', statement_md: `${m} a`, answer_md: 'x', topic_id: randomUUID() }]),
      true,
    );
    expect(r.valid).toBe(false);
    const e = r.errors.find((x) => x.row === 2 && x.code === 'topic_not_found');
    expect(e, JSON.stringify(r.errors)).toBeDefined();
    expect(e!.field).toBe('topic_id');
  });
});

describe('preview[].tags normalizado', () => {
  it('JSON: ["  Node ", "node", "NODE", "Go"] → ["node", "go"] (ordem da primeira aparição)', async () => {
    const m = marker();
    const r = await imp(
      'json',
      jsonDoc([essay(`${m} tags`, { tags: ['  Node ', 'node', 'NODE', 'Go'] })]),
      true,
    );
    expect(r.errors).toEqual([]);
    expect(r.preview).toHaveLength(1);
    expect(r.preview[0]!.tags).toEqual(['node', 'go']);
    expect(await countM(m)).toBe(0);
  });

  it('CSV: "  Node ;node;NODE;Go" → ["node", "go"]', async () => {
    const m = marker();
    const r = await imp(
      'csv',
      csvDoc([
        { type: 'essay', statement_md: `${m} tags`, answer_md: 'x', tags: '  Node ;node;NODE;Go' },
      ]),
      true,
    );
    expect(r.errors).toEqual([]);
    expect(r.preview[0]!.tags).toEqual(['node', 'go']);
    expect(await countM(m)).toBe(0);
  });
});

describe('BOM no content', () => {
  it('JSON com BOM → aceito e gravado', async () => {
    const m = marker();
    const content = `﻿${jsonDoc([essay(`${m} bom`)])}`;
    expect(content.charCodeAt(0)).toBe(0xfeff);
    const r = await imp('json', content, false);
    expect(r.valid, JSON.stringify(r.errors)).toBe(true);
    expect(r.created).toBe(1);
    expect(await countM(m)).toBe(1);
  });

  it('CSV com BOM → aceito', async () => {
    const m = marker();
    const r = await imp(
      'csv',
      csvDoc([{ type: 'essay', statement_md: `${m} bom`, answer_md: 'x' }], true),
      true,
    );
    expect(r.valid, JSON.stringify(r.errors)).toBe(true);
    expect(r.total).toBe(1);
  });
});
