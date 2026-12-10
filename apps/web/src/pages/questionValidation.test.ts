import { describe, expect, it } from 'vitest';
import type { QuestionDetail } from '@cortex/shared';
import {
  answerKeyChanged,
  onlyOptionTextChanged,
  buildUpdateBody,
  initialFormState,
  validateQuestionForm,
} from './questionValidation';
import type { QuestionFormState } from './questionValidation';

const opts = (...correct: boolean[]) =>
  correct.map((isCorrect, i) => ({ key: `k${i}`, textMd: `op ${i}`, isCorrect }));

function form(over: Partial<QuestionFormState>): QuestionFormState {
  return { ...initialFormState(), statementMd: 'Enunciado', ...over };
}

describe('validateQuestionForm', () => {
  it('enunciado vazio', () => {
    expect(validateQuestionForm(form({ statementMd: ' ' }))).toBe('empty_statement');
  });
  it('single sem correta', () => {
    expect(validateQuestionForm(form({ type: 'single', options: opts(false, false) }))).toBe(
      'single_needs_one_correct',
    );
  });
  it('single válida', () => {
    expect(validateQuestionForm(form({ type: 'single', options: opts(true, false) }))).toBeNull();
  });
  it('multiple com todas corretas', () => {
    expect(validateQuestionForm(form({ type: 'multiple', options: opts(true, true, true) }))).toBe(
      'multiple_correct_range',
    );
  });
  it('multiple válida', () => {
    expect(
      validateQuestionForm(form({ type: 'multiple', options: opts(true, true, false) })),
    ).toBeNull();
  });
  it('menos de 2 opções', () => {
    expect(validateQuestionForm(form({ type: 'single', options: opts(true) }))).toBe(
      'too_few_options',
    );
  });
  it('mais de 10 opções', () => {
    const many = opts(true, ...Array<boolean>(10).fill(false));
    expect(validateQuestionForm(form({ type: 'single', options: many }))).toBe('too_many_options');
  });
  it('opção com texto vazio', () => {
    const o = opts(true, false);
    o[1]!.textMd = ' ';
    expect(validateQuestionForm(form({ type: 'single', options: o }))).toBe('empty_option');
  });
  it('true_false ignora opções e é sempre válido', () => {
    expect(validateQuestionForm(form({ type: 'true_false', options: [] }))).toBeNull();
  });
  it('essay sem resposta modelo', () => {
    expect(validateQuestionForm(form({ type: 'essay', options: [], answerMd: ' ' }))).toBe(
      'empty_answer',
    );
    expect(validateQuestionForm(form({ type: 'essay', options: [], answerMd: 'x' }))).toBeNull();
  });
  it('peso e ano fora do intervalo', () => {
    expect(validateQuestionForm(form({ weight: '0', options: opts(true, false) }))).toBe(
      'invalid_weight',
    );
    expect(validateQuestionForm(form({ year: '1800', options: opts(true, false) }))).toBe(
      'invalid_year',
    );
  });
});

describe('initialFormState', () => {
  it('pré-preenche a partir do state da nota', () => {
    const s = initialFormState(undefined, { statementMd: 'Trecho', noteId: 'n1', topicId: 't1' });
    expect(s.statementMd).toBe('Trecho');
    expect(s.noteId).toBe('n1');
    expect(s.topicId).toBe('t1');
    expect(s.type).toBe('single');
    expect(s.options).toHaveLength(2);
  });
  it('sem state fica vazio', () => {
    const s = initialFormState(undefined, null);
    expect(s.statementMd).toBe('');
    expect(s.noteId).toBeNull();
    expect(s.topicId).toBeNull();
  });
});

const detail: QuestionDetail = {
  id: 'q',
  type: 'single',
  preview: '',
  difficulty: 'easy',
  weight: 3,
  topicId: null,
  noteId: null,
  collectionId: null,
  source: null,
  year: null,
  tags: [],
  createdAt: '',
  updatedAt: '',
  stats: { attempts: 2, correct: 1, lastAttemptAt: null },
  statementMd: 'E',
  explanationMd: '',
  answerMd: null,
  version: 1,
  options: [
    { id: 'a', position: 0, textMd: 'A', isCorrect: true },
    { id: 'b', position: 1, textMd: 'B', isCorrect: false },
  ],
};

describe('edição', () => {
  it('preserva ids das opções existentes e omite nas novas', () => {
    const f = initialFormState(detail);
    f.options.push({ key: 'n', textMd: 'C', isCorrect: false });
    const body = buildUpdateBody(f);
    expect(body.options?.map((o) => o.id)).toEqual(['a', 'b', undefined]);
  });
  it('detecta mudança de gabarito', () => {
    const f = initialFormState(detail);
    expect(answerKeyChanged(detail, f)).toBe(false);
    f.options[0]!.isCorrect = false;
    f.options[1]!.isCorrect = true;
    expect(answerKeyChanged(detail, f)).toBe(true);
  });
  it('texto, ordem e answerMd não mudam a versão', () => {
    const f = initialFormState(detail);
    f.options[0]!.textMd = 'outro';
    expect(answerKeyChanged(detail, f)).toBe(false);
    expect(onlyOptionTextChanged(detail, f)).toBe(true);
    const g = initialFormState(detail);
    g.options.reverse();
    expect(answerKeyChanged(detail, g)).toBe(false);
    const e = { ...detail, type: 'essay' as const, options: [], answerMd: 'x' };
    const fe = initialFormState(e);
    fe.answerMd = 'y';
    expect(answerKeyChanged(e, fe)).toBe(false);
  });
  it('opção nova ou removida muda a versão', () => {
    const f = initialFormState(detail);
    f.options.push({ key: 'n', textMd: 'C', isCorrect: false });
    expect(answerKeyChanged(detail, f)).toBe(true);
    const g = initialFormState(detail);
    g.options.pop();
    expect(answerKeyChanged(detail, g)).toBe(true);
  });
  it('true_false muda só com correctAnswer', () => {
    const tf = { ...detail, type: 'true_false' as const };
    const f = initialFormState(tf);
    expect(answerKeyChanged(tf, f)).toBe(false);
    f.correctAnswer = !f.correctAnswer;
    expect(answerKeyChanged(tf, f)).toBe(true);
  });
});
