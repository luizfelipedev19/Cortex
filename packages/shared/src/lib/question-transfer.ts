import { questionTransferItemSchema, type QuestionTransferItem } from '../schemas/question-transfer.js';
import { escapeFormula, unescapeFormula } from './csv.js';

const MAX_OPTIONS = 10;

export const QUESTION_CSV_HEADER: readonly string[] = [
  'type',
  'statement_md',
  ...Array.from({ length: MAX_OPTIONS }, (_, i) => `option${i + 1}`),
  'correct',
  'answer_md',
  'explanation_md',
  'difficulty',
  'weight',
  'topic_id',
  'topic',
  'source',
  'year',
  'tags',
];

export type CsvItemError = { field: string | null; code: string };

export function validateCsvHeader(
  header: string[],
): { ok: true } | { ok: false; errors: { field: string; code: 'unknown_column' | 'missing_column' }[] } {
  const errors: { field: string; code: 'unknown_column' | 'missing_column' }[] = [];
  const known = new Set(QUESTION_CSV_HEADER);
  const seen = new Set<string>();
  for (const raw of header) {
    const name = raw.trim();
    if (!known.has(name)) errors.push({ field: name, code: 'unknown_column' });
    seen.add(name);
  }
  for (const name of QUESTION_CSV_HEADER) {
    if (!seen.has(name)) errors.push({ field: name, code: 'missing_column' });
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

export function itemToCsvCells(item: QuestionTransferItem): string[] {
  let correct = '';
  if (item.type === 'single' || item.type === 'multiple') {
    const idx: number[] = [];
    item.options.forEach((o, i) => {
      if (o.isCorrect) idx.push(i + 1);
    });
    correct = idx.join(';');
  } else if (item.type === 'true_false') {
    correct = item.correctAnswer === true ? 'true' : item.correctAnswer === false ? 'false' : '';
  }
  const cells: string[] = [item.type, escapeFormula(item.statementMd)];
  for (let i = 0; i < MAX_OPTIONS; i++) cells.push(escapeFormula(item.options[i]?.textMd ?? ''));
  cells.push(
    correct,
    escapeFormula(item.answerMd ?? ''),
    escapeFormula(item.explanationMd),
    item.difficulty,
    String(item.weight),
    item.topicId ?? '',
    escapeFormula(item.topic ?? ''),
    escapeFormula(item.source ?? ''),
    item.year == null ? '' : String(item.year),
    escapeFormula(item.tags.join(';')),
  );
  return cells;
}

const FIELD_TO_COLUMN: Record<string, string> = {
  statementMd: 'statement_md',
  answerMd: 'answer_md',
  explanationMd: 'explanation_md',
  topicId: 'topic_id',
  correctAnswer: 'correct',
};

function columnOf(path: PropertyKey[]): string | null {
  const head = path[0];
  if (head === undefined) return null;
  if (head === 'options' && typeof path[1] === 'number') return `option${path[1] + 1}`;
  const name = String(head);
  return FIELD_TO_COLUMN[name] ?? name;
}

function parseIntCell(raw: string): number | null {
  const s = raw.trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isInteger(n) ? n : Number.NaN;
}

export function csvRecordToItem(
  header: string[],
  cells: string[],
): { ok: true; item: QuestionTransferItem } | { ok: false; errors: CsvItemError[] } {
  const errors: CsvItemError[] = [];
  const cols = new Map<string, string>();
  header.forEach((h, i) => {
    const name = h.trim();
    if (!cols.has(name)) cols.set(name, unescapeFormula(cells[i] ?? ''));
  });
  if (cells.length > header.length && cells.slice(header.length).some((c) => c !== '')) {
    errors.push({ field: null, code: 'extra_cells' });
  }
  const get = (name: string) => cols.get(name) ?? '';

  const type = get('type').trim().toLowerCase();
  if (type !== 'single' && type !== 'multiple' && type !== 'true_false' && type !== 'essay') {
    return { ok: false, errors: [...errors, { field: 'type', code: 'invalid_type' }] };
  }

  const texts: string[] = [];
  let gapSeen = false;
  for (let i = 1; i <= MAX_OPTIONS; i++) {
    const v = get(`option${i}`);
    if (v.trim() === '') {
      gapSeen = true;
    } else if (gapSeen) {
      errors.push({ field: `option${i}`, code: 'options_gap' });
      break;
    } else {
      texts.push(v);
    }
  }

  const correctRaw = get('correct').trim();
  const correctIdx = new Set<number>();
  let correctAnswer: boolean | null = null;
  if (type === 'single' || type === 'multiple') {
    if (correctRaw !== '') {
      for (const part of correctRaw.split(';')) {
        const n = parseIntCell(part);
        if (n === null || Number.isNaN(n) || n < 1 || n > texts.length) {
          errors.push({ field: 'correct', code: 'invalid_correct' });
          break;
        }
        correctIdx.add(n);
      }
    }
  } else if (type === 'true_false') {
    const v = correctRaw.toLowerCase();
    if (v === 'true' || v === 'verdadeiro') correctAnswer = true;
    else if (v === 'false' || v === 'falso') correctAnswer = false;
    else errors.push({ field: 'correct', code: 'invalid_correct' });
  } else if (correctRaw !== '') {
    errors.push({ field: 'correct', code: 'invalid_correct' });
  }

  const weight = parseIntCell(get('weight'));
  if (weight !== null && Number.isNaN(weight)) errors.push({ field: 'weight', code: 'invalid_number' });
  const year = parseIntCell(get('year'));
  if (year !== null && Number.isNaN(year)) errors.push({ field: 'year', code: 'invalid_number' });

  if (errors.length > 0) return { ok: false, errors };

  const difficulty = get('difficulty').trim().toLowerCase();
  const answer = get('answer_md');
  const parsed = questionTransferItemSchema.safeParse({
    type,
    statementMd: get('statement_md'),
    options: texts.map((textMd, i) => ({ textMd, isCorrect: correctIdx.has(i + 1) })),
    correctAnswer,
    answerMd: answer === '' ? null : answer,
    explanationMd: get('explanation_md'),
    difficulty: difficulty === '' ? undefined : difficulty,
    weight: weight ?? undefined,
    topicId: get('topic_id').trim() || null,
    topic: get('topic').trim() || null,
    source: get('source') || null,
    year,
    tags: get('tags')
      .split(';')
      .map((t) => t.trim())
      .filter((t) => t !== ''),
  });
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((is) => ({
        field: columnOf(is.path),
        code: is.code === 'custom' ? is.message : is.code,
      })),
    };
  }
  return { ok: true, item: parsed.data };
}
