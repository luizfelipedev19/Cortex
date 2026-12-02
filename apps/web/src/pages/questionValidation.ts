import { validateChoiceOptions } from '@cortex/shared';
import type {
  CreateQuestion,
  Difficulty,
  QuestionDetail,
  QuestionType,
  UpdateQuestion,
} from '@cortex/shared';

export const MAX_OPTIONS = 10;
export const MIN_OPTIONS = 2;

export interface OptionDraft {
  /** Chave só de UI (React); `id` é o da API e só existe em opções já salvas. */
  key: string;
  id?: string;
  textMd: string;
  isCorrect: boolean;
}

export interface QuestionFormState {
  type: QuestionType;
  statementMd: string;
  explanationMd: string;
  difficulty: Difficulty;
  weight: string;
  source: string;
  year: string;
  topicId: string | null;
  noteId: string | null;
  tags: string[];
  options: OptionDraft[];
  correctAnswer: boolean;
  answerMd: string;
}

/** Dados vindos de "Criar questão da seleção" (state do router). */
export interface QuestionPrefill {
  statementMd?: string;
  noteId?: string;
  topicId?: string;
}

let seq = 0;
export const newOptionKey = () => `opt-${++seq}`;
export const emptyOption = (): OptionDraft => ({ key: newOptionKey(), textMd: '', isCorrect: false });

/** Estado inicial do formulário: questão existente, pré-preenchimento da nota ou vazio. */
export function initialFormState(
  question?: QuestionDetail,
  prefill?: QuestionPrefill | null,
): QuestionFormState {
  if (question) {
    return {
      type: question.type,
      statementMd: question.statementMd,
      explanationMd: question.explanationMd,
      difficulty: question.difficulty,
      weight: String(question.weight),
      source: question.source ?? '',
      year: question.year === null ? '' : String(question.year),
      topicId: question.topicId,
      noteId: question.noteId,
      tags: question.tags,
      options:
        question.type === 'single' || question.type === 'multiple'
          ? question.options.map((o) => ({
              key: newOptionKey(),
              id: o.id,
              textMd: o.textMd,
              isCorrect: o.isCorrect,
            }))
          : [],
      // true_false: a API cria "Verdadeiro" na posição 0 e "Falso" na 1.
      correctAnswer: question.type === 'true_false' ? (question.options[0]?.isCorrect ?? true) : true,
      answerMd: question.answerMd ?? '',
    };
  }
  return {
    type: 'single',
    statementMd: prefill?.statementMd ?? '',
    explanationMd: '',
    difficulty: 'medium',
    weight: '1',
    source: '',
    year: '',
    topicId: prefill?.topicId ?? null,
    noteId: prefill?.noteId ?? null,
    tags: [],
    options: [emptyOption(), emptyOption()],
    correctAnswer: true,
    answerMd: '',
  };
}

/** Devolve um código de erro (mapeado em errorText) ou null. Espelha os refinements do shared. */
export function validateQuestionForm(f: QuestionFormState): string | null {
  if (f.statementMd.trim() === '') return 'empty_statement';
  const weight = Number(f.weight);
  if (f.weight.trim() === '' || !Number.isInteger(weight) || weight < 1 || weight > 100) {
    return 'invalid_weight';
  }
  if (f.year.trim() !== '') {
    const year = Number(f.year);
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return 'invalid_year';
  }
  if (f.type === 'single' || f.type === 'multiple') {
    if (f.options.length < MIN_OPTIONS) return 'too_few_options';
    if (f.options.length > MAX_OPTIONS) return 'too_many_options';
    if (f.options.some((o) => o.textMd.trim() === '')) return 'empty_option';
    if (validateChoiceOptions(f.type, f.options) !== null) {
      return f.type === 'single' ? 'single_needs_one_correct' : 'multiple_correct_range';
    }
  }
  if (f.type === 'essay' && f.answerMd.trim() === '') return 'empty_answer';
  return null;
}

function common(f: QuestionFormState) {
  return {
    statementMd: f.statementMd,
    explanationMd: f.explanationMd,
    difficulty: f.difficulty,
    weight: Number(f.weight),
    topicId: f.topicId,
    noteId: f.noteId,
    source: f.source.trim() === '' ? null : f.source.trim(),
    year: f.year.trim() === '' ? null : Number(f.year),
    tags: f.tags,
  };
}

const optionBody = (o: OptionDraft) => ({ textMd: o.textMd, isCorrect: o.isCorrect });

export function buildCreateBody(f: QuestionFormState): CreateQuestion {
  const base = common(f);
  switch (f.type) {
    case 'single':
    case 'multiple':
      return { ...base, type: f.type, options: f.options.map(optionBody) };
    case 'true_false':
      return { ...base, type: 'true_false', correctAnswer: f.correctAnswer };
    case 'essay':
      return { ...base, type: 'essay', answerMd: f.answerMd };
  }
}

/** PATCH: opções existentes levam o `id` (a API preserva o histórico por id). */
export function buildUpdateBody(f: QuestionFormState): UpdateQuestion {
  const base = { ...common(f), type: f.type };
  switch (f.type) {
    case 'single':
    case 'multiple':
      return {
        ...base,
        options: f.options.map((o) => ({ ...(o.id ? { id: o.id } : {}), ...optionBody(o) })),
      };
    case 'true_false':
      return { ...base, correctAnswer: f.correctAnswer };
    case 'essay':
      return { ...base, answerMd: f.answerMd };
  }
}

/**
 * Espelha quando a API incrementa `version`: muda o conjunto de ids das opções (nova ou removida),
 * algum `isCorrect`, ou o `correctAnswer` do true_false. Texto, ordem e answerMd não contam.
 */
export function answerKeyChanged(original: QuestionDetail, f: QuestionFormState): boolean {
  if (original.type === 'single' || original.type === 'multiple') {
    const before = new Map(original.options.map((o) => [o.id, o.isCorrect]));
    if (f.options.length !== before.size) return true;
    return f.options.some((o) => o.id === undefined || before.get(o.id) !== o.isCorrect);
  }
  if (original.type === 'true_false') return (original.options[0]?.isCorrect ?? true) !== f.correctAnswer;
  return false;
}

/** Só o texto de alguma opção existente mudou: não marca tentativas como antigas, mesmo mudando o sentido. */
export function onlyOptionTextChanged(original: QuestionDetail, f: QuestionFormState): boolean {
  if (answerKeyChanged(original, f)) return false;
  if (original.type !== 'single' && original.type !== 'multiple') return false;
  const before = new Map(original.options.map((o) => [o.id, o.textMd]));
  return f.options.some((o) => o.id !== undefined && before.get(o.id) !== o.textMd);
}
