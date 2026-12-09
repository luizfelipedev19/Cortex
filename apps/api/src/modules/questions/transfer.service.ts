import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  csvRecordToItem,
  detectDelimiter,
  itemToCsvCells,
  normalizeSearch,
  parseCsv,
  QUESTION_CSV_HEADER,
  questionTransferItemSchema,
  serializeCsvRow,
  validateCsvHeader,
  type ExportQuery,
  type ImportReport,
  type ImportRequest,
  type QuestionTransferItem,
} from '@cortex/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { deriveQuestionFields } from '../../lib/question-derived.js';
import { resolveTopicIdSets } from '../../lib/topic-scope.js';
import { normalizeTagName, upsertTagIds } from '../tags/repository.js';
import { createQuestionsRepository, type ExportRow } from './repository.js';
import { currentUserId, runAsUser } from '../../lib/tenant.js';

const MAX_ROWS = 5000;
const MAX_ERRORS = 200;
const MAX_PREVIEW = 20;
const CSV_MAX_FIELDS = 30;
const EXPORT_PAGE = 200;

// SQL Server aceita no máximo 2.100 parâmetros por comando; o Prisma envia 1 por coluna de cada linha.
// questions: 16 colunas -> 100 linhas = 1.600. question_options: 6 -> 250 = 1.500. question_tags: 2 -> 1.000 = 2.000.
const QUESTION_BATCH = 100;
const OPTION_BATCH = 250;
const TAG_LINK_BATCH = 1000;
// statement_hash IN (...): um parâmetro por hash.
const HASH_BATCH = 1000;
const TAG_NAME_BATCH = 1000;

type ReportError = ImportReport['errors'][number];
type Entry = {
  row: number;
  item: QuestionTransferItem;
  topicId: string | null;
  options: { textMd: string; isCorrect: boolean }[];
  derived: ReturnType<typeof deriveQuestionFields>;
};

const fileError = (code: string, message: string | null = null): ReportError => ({
  row: 0,
  field: null,
  code,
  message,
});

const stripBom = (s: string) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function optionsOf(item: QuestionTransferItem): { textMd: string; isCorrect: boolean }[] {
  if (item.type === 'true_false') {
    return [
      { textMd: 'Verdadeiro', isCorrect: item.correctAnswer === true },
      { textMd: 'Falso', isCorrect: item.correctAnswer !== true },
    ];
  }
  return item.type === 'essay' ? [] : item.options.map((o) => ({ textMd: o.textMd, isCorrect: o.isCorrect }));
}

function parseJsonItems(
  content: string,
  errors: ReportError[],
): { total: number; items: { row: number; raw: unknown }[] } {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    // Inclui RangeError de aninhamento excessivo.
    errors.push(fileError('invalid_json'));
    return { total: 0, items: [] };
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    errors.push(fileError('invalid_json'));
    return { total: 0, items: [] };
  }
  const { version, questions } = doc as { version?: unknown; questions?: unknown };
  if (version !== 1) {
    errors.push(fileError('unsupported_version'));
    return { total: 0, items: [] };
  }
  if (!Array.isArray(questions)) {
    errors.push(fileError('invalid_json', 'questions'));
    return { total: 0, items: [] };
  }
  if (questions.length > MAX_ROWS) {
    errors.push(fileError('too_many_rows'));
    return { total: 0, items: [] };
  }
  return { total: questions.length, items: questions.map((raw, i) => ({ row: i + 1, raw })) };
}

function parseCsvItems(
  content: string,
  errors: ReportError[],
): { total: number; items: { row: number; item: QuestionTransferItem }[] } {
  const nl = content.search(/[\r\n]/);
  const delimiter = detectDelimiter(nl === -1 ? content : content.slice(0, nl));
  // +1: o cabeçalho conta como registro.
  const parsed = parseCsv(content, { delimiter, maxRecords: MAX_ROWS + 1, maxFields: CSV_MAX_FIELDS });
  if (!parsed.ok) {
    const code = parsed.error === 'too_many_records' ? 'too_many_rows' : parsed.error;
    errors.push(fileError(code, parsed.error === 'too_many_records' ? null : `line ${parsed.line}`));
    return { total: 0, items: [] };
  }
  const [head, ...rows] = parsed.records;
  const header = (head?.cells ?? []).map((h) => h.trim());
  const check = validateCsvHeader(header);
  if (!check.ok) {
    for (const e of check.errors) errors.push({ row: 1, field: e.field || null, code: e.code, message: null });
    return { total: rows.length, items: [] };
  }
  const items: { row: number; item: QuestionTransferItem }[] = [];
  for (const rec of rows) {
    const r = csvRecordToItem(header, rec.cells);
    if (r.ok) items.push({ row: rec.line, item: r.item });
    else for (const e of r.errors) errors.push({ row: rec.line, field: e.field, code: e.code, message: null });
  }
  return { total: rows.length, items };
}

type TopicRow = { id: string; name: string; parentId: string | null };

// Nomes da raiz até o tema; `seen` protege contra ciclos nos dados.
function topicPathParts(byId: Map<string, TopicRow>, row: TopicRow): string[] {
  const parts = [row.name];
  const seen = new Set([row.id]);
  for (let p = row.parentId ? byId.get(row.parentId) : undefined; p && !seen.has(p.id); p = p.parentId ? byId.get(p.parentId) : undefined) {
    seen.add(p.id);
    parts.unshift(p.name);
  }
  return parts;
}

// Índice de uma trilha: ids, caminhos ancorados na raiz ("pai > filho") e nomes, tudo por normalizeSearch.
function buildTopicIndex(rows: TopicRow[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ids = new Set(byId.keys());
  const paths = new Map<string, string[]>();
  const names = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, key: string, id: string) => {
    const l = m.get(key);
    if (l) l.push(id);
    else m.set(key, [id]);
  };
  for (const r of rows) {
    add(paths, normalizeSearch(topicPathParts(byId, r).join(' > ')), r.id);
    add(names, normalizeSearch(r.name), r.id);
  }
  return { ids, paths, names };
}

type TopicIndex = ReturnType<typeof buildTopicIndex>;

function resolveTopic(
  index: TopicIndex,
  item: QuestionTransferItem,
  idField: 'topicId' | 'topic_id',
): { topicId: string | null } | { field: string; code: 'topic_not_found' | 'topic_ambiguous' } {
  const byId = item.topicId?.toLowerCase();
  if (byId && index.ids.has(byId)) return { topicId: byId };
  const name = item.topic?.trim();
  if (!name) return byId ? { field: idField, code: 'topic_not_found' } : { topicId: null };
  const keys = [normalizeSearch(name)];
  if (name.includes('>')) keys.push(normalizeSearch(name.split('>').map((s) => s.trim()).join(' > ')));
  let found: string[] | undefined;
  for (const k of keys) found ??= index.paths.get(k);
  for (const k of keys) found ??= index.names.get(k);
  if (!found) return { field: 'topic', code: 'topic_not_found' };
  const [only] = found;
  return found.length === 1 && only ? { topicId: only } : { field: 'topic', code: 'topic_ambiguous' };
}

function topicPaths(rows: TopicRow[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = new Map<string, string>();
  for (const r of rows) {
    out.set(r.id, topicPathParts(byId, r).join(' > '));
  }
  return out;
}

function toExportItem(q: ExportRow, paths: Map<string, string>): QuestionTransferItem {
  const type = q.type as QuestionTransferItem['type'];
  const choice = type === 'single' || type === 'multiple';
  return {
    type,
    statementMd: q.statementMd,
    options: choice ? q.options.map((o) => ({ textMd: o.textMd, isCorrect: o.isCorrect })) : [],
    // true_false: a opção "Verdadeiro" é a de posição 0.
    correctAnswer: type === 'true_false' ? (q.options[0]?.isCorrect ?? false) : null,
    answerMd: type === 'essay' ? q.answerMd : null,
    explanationMd: q.explanationMd,
    difficulty: q.difficulty as QuestionTransferItem['difficulty'],
    weight: q.weight,
    topicId: q.topicId,
    topic: q.topicId ? (paths.get(q.topicId) ?? null) : null,
    source: q.source,
    year: q.year,
    tags: q.tags.map((t) => t.tag.name).sort(),
  };
}

// Uma importação por vez no processo: cada uma segura até ~5 MB x cópias, uma conexão por até 120 s
// e locks em tags (duas com a mesma tag nova disputariam o unique).
// Importações de contas diferentes entram numa fila (uma por vez): duas ao mesmo tempo se travam entre si no
// banco (deadlock), e uma conta com importação em curso ou na fila não pode abrir outra. Quem espera só
// aguarda a vez; passou de MAX_QUEUED_IMPORTS na fila, o servidor responde "ocupado".
const importingUsers = new Set<string>();
const importQueue: (() => void)[] = [];
let importActive = false;
const MAX_QUEUED_IMPORTS = 5;

async function acquireImportSlot(userId: string): Promise<() => void> {
  if (importingUsers.has(userId)) throw new AppError(409, 'import_in_progress');
  if (importQueue.length >= MAX_QUEUED_IMPORTS) throw new AppError(409, 'server_busy');
  importingUsers.add(userId);
  if (importActive) await new Promise<void>((resolve) => importQueue.push(resolve));
  else importActive = true;
  return () => {
    importingUsers.delete(userId);
    const next = importQueue.shift();
    if (next) next(); // passa a vez sem soltar o "ativo"
    else importActive = false;
  };
}

export function createQuestionsTransferService(prisma: PrismaClient) {
  const repo = createQuestionsRepository(prisma);

  async function findExistingHashes(hashes: string[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for (const batch of chunk([...new Set(hashes)], HASH_BATCH)) {
      const rows = await prisma.question.findMany({
        where: { statementHash: { in: batch }, deletedAt: null },
        select: { id: true, statementHash: true },
        orderBy: { createdAt: 'asc' },
      });
      for (const r of rows) if (!found.has(r.statementHash)) found.set(r.statementHash, r.id);
    }
    return found;
  }

  async function commit(entries: Entry[]): Promise<void> {
    const tagNames = [
      ...new Set(entries.flatMap((e) => e.item.tags.map(normalizeTagName)).filter((n) => n.length > 0)),
    ];
    const base = Date.now();
    await prisma.$transaction(
      async (tx) => {
        const tagId = new Map<string, string>();
        for (const names of chunk(tagNames, TAG_NAME_BATCH)) {
          const ids = await upsertTagIds(tx, names);
          names.forEach((n, i) => tagId.set(n, ids[i]!));
        }

        const userId = currentUserId();
        const questions: Prisma.QuestionCreateManyInput[] = [];
        const options: Prisma.QuestionOptionCreateManyInput[] = [];
        const links: Prisma.QuestionTagCreateManyInput[] = [];
        entries.forEach((e, i) => {
          const id = randomUUID();
          // created_at crescente na ordem do arquivo: o export (keyset created_at, id) preserva essa ordem.
          const at = new Date(base + i);
          questions.push({
            id,
            userId,
            type: e.item.type,
            statementMd: e.item.statementMd,
            explanationMd: e.item.explanationMd,
            answerMd: e.item.type === 'essay' ? (e.item.answerMd ?? null) : null,
            ...e.derived,
            difficulty: e.item.difficulty,
            weight: e.item.weight,
            source: e.item.source ?? null,
            year: e.item.year ?? null,
            topicId: e.topicId,
            createdAt: at,
            updatedAt: at,
          });
          e.options.forEach((o, position) => options.push({ id: randomUUID(), userId, questionId: id, position, ...o }));
          const own = new Set(e.item.tags.map(normalizeTagName).filter((n) => n.length > 0));
          for (const n of own) links.push({ userId, questionId: id, tagId: tagId.get(n)! });
        });

        for (const data of chunk(questions, QUESTION_BATCH)) await tx.question.createMany({ data });
        for (const data of chunk(options, OPTION_BATCH)) await tx.questionOption.createMany({ data });
        for (const data of chunk(links, TAG_LINK_BATCH)) await tx.questionTag.createMany({ data });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  async function runImport(req: ImportRequest): Promise<ImportReport> {
    const track = await prisma.track.findUnique({ where: { id: req.trackId }, select: { id: true } });
    if (!track) throw notFound();

    const errors: ReportError[] = [];
    const content = stripBom(req.content);
    let total: number;
    let parsedItems: { row: number; item: QuestionTransferItem }[];
    if (req.format === 'json') {
      const j = parseJsonItems(content, errors);
      total = j.total;
      parsedItems = [];
      for (const { row, raw } of j.items) {
        const r = questionTransferItemSchema.safeParse(raw);
        if (r.success) {
          parsedItems.push({ row, item: r.data });
          continue;
        }
        for (const is of r.error.issues) {
          errors.push({
            row,
            field: is.path.length ? is.path.map(String).join('.') : null,
            code: is.code === 'custom' ? is.message : is.code,
            message: is.code === 'custom' ? null : is.message,
          });
        }
      }
    } else {
      const c = parseCsvItems(content, errors);
      total = c.total;
      parsedItems = c.items;
    }

    const needsTopics = parsedItems.some(({ item }) => item.topicId || item.topic);
    const index = needsTopics
      ? buildTopicIndex(
          await prisma.topic.findMany({
            where: { trackId: req.trackId },
            select: { id: true, name: true, parentId: true },
          }),
        )
      : null;

    const entries: Entry[] = [];
    for (const { row, item } of parsedItems) {
      let topicId: string | null = null;
      if (index) {
        const t = resolveTopic(index, item, req.format === 'json' ? 'topicId' : 'topic_id');
        if ('code' in t) {
          errors.push({ row, field: t.field, code: t.code, message: null });
          continue;
        }
        topicId = t.topicId;
      }
      const options = optionsOf(item);
      entries.push({
        row,
        item,
        topicId,
        options,
        derived: deriveQuestionFields({
          statementMd: item.statementMd,
          optionsMd: options.map((o) => o.textMd),
          answerMd: item.type === 'essay' ? item.answerMd : null,
          explanationMd: item.explanationMd,
          source: item.source,
        }),
      });
    }

    const warnings: ImportReport['warnings'] = [];
    if (entries.length > 0) {
      const existing = await findExistingHashes(entries.map((e) => e.derived.statementHash));
      const inFile = new Set<string>();
      for (const e of entries) {
        const hash = e.derived.statementHash;
        const existingId = existing.get(hash);
        if (existingId) warnings.push({ row: e.row, code: 'duplicate_existing', questionId: existingId });
        if (inFile.has(hash)) warnings.push({ row: e.row, code: 'duplicate_in_file', questionId: null });
        inFile.add(hash);
      }
    }

    errors.sort((a, b) => a.row - b.row);
    const valid = errors.length === 0;
    let created = 0;
    if (valid && !req.dryRun && entries.length > 0) {
      await commit(entries);
      created = entries.length;
    }

    return {
      dryRun: req.dryRun,
      valid,
      total,
      created,
      // Só os primeiros 200 erros vão no relatório.
      truncated: errors.length > MAX_ERRORS,
      errors: errors.slice(0, MAX_ERRORS),
      warnings,
      preview: entries.slice(0, MAX_PREVIEW).map((e) => ({
        row: e.row,
        type: e.item.type,
        preview: e.derived.preview,
        topicId: e.topicId,
        tags: [...new Set(e.item.tags.map(normalizeTagName).filter((n) => n.length > 0))],
      })),
    };
  }

  return {
    async importQuestions(req: ImportRequest): Promise<ImportReport> {
      const release = await acquireImportSlot(currentUserId());
      try {
        return await runImport(req);
      } finally {
        release();
      }
    },

    // O primeiro lote é lido antes de responder: falha de banco ainda vira 500 normal, não arquivo vazio.
    // Depois dos headers, um erro só pode truncar o arquivo (logado).
    async exportQuestions(
      q: ExportQuery,
      log: { error: (o: object, msg: string) => void },
    ): Promise<{ filename: string; contentType: string; stream: Readable }> {
      const filters = {
        topicIdSets: await resolveTopicIdSets(prisma, q),
        tag: q.tag ? normalizeTagName(q.tag) : undefined,
        type: q.type,
      };
      const paths = topicPaths(await prisma.topic.findMany({ select: { id: true, name: true, parentId: true } }));
      // O gerador abaixo retoma fora da requisição (no ritmo do socket): guarda o dono e o reaplica a cada página.
      const owner = currentUserId();
      const first = await repo.exportPage(filters, null, EXPORT_PAGE);
      const isJson = q.format === 'json';

      async function* body(): AsyncGenerator<string> {
        try {
          yield isJson
            ? `{"version":1,"exportedAt":${JSON.stringify(new Date().toISOString())},"questions":[`
            : '\ufeff' + serializeCsvRow([...QUESTION_CSV_HEADER], q.delimiter);
          let page = first;
          let n = 0;
          while (page.length > 0) {
            let out = '';
            for (const row of page) {
              const item = toExportItem(row, paths);
              out += isJson
                ? (n++ > 0 ? ',' : '') + JSON.stringify(item)
                : serializeCsvRow(itemToCsvCells(item), q.delimiter);
            }
            yield out;
            if (page.length < EXPORT_PAGE) break;
            const last = page[page.length - 1]!;
            page = await runAsUser(owner, () =>
              repo.exportPage(filters, { createdAt: last.createdAt, id: last.id }, EXPORT_PAGE),
            );
          }
          if (isJson) yield ']}';
        } catch (err) {
          log.error({ err }, 'export interrompido; arquivo truncado');
        }
      }

      const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
      return {
        filename: `cortex-questoes-${day}.${q.format}`,
        contentType: isJson ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
        stream: Readable.from(body(), { objectMode: false }),
      };
    },
  };
}
