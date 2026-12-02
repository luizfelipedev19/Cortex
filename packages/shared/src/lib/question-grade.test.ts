import { describe, expect, it } from 'vitest';
import { gradeChoice, selectCountOf, validateChoiceOptions } from './question-grade.js';

type Options = Parameters<typeof validateChoiceOptions>[1];

/** 'TFF' → 3 opções, a 1ª correta. */
function opts(pattern: string): Options {
  return [...pattern].map((c, i) => ({ textMd: `opção ${i + 1}`, isCorrect: c === 'T' }));
}

const INVALID = 'invalid_options';

describe('validateChoiceOptions: single (2..10, exatamente 1 correta)', () => {
  it.each(['TF', 'FT', 'TFFF', 'T' + 'F'.repeat(9)])('%s é válido', (p: string) => {
    expect(validateChoiceOptions('single', opts(p))).toBeNull();
  });

  it.each([
    ['1 opção', 'T'],
    ['11 opções', 'T' + 'F'.repeat(10)],
    ['0 opções', ''],
    ['nenhuma correta', 'FFF'],
    ['2 corretas', 'TTF'],
    ['todas corretas', 'TT'],
  ])('%s → invalid_options', (_l: string, p: string) => {
    expect(validateChoiceOptions('single', opts(p))).toBe(INVALID);
  });
});

describe('validateChoiceOptions: multiple (2..10, corretas de 2 até n−1)', () => {
  it.each(['TTF', 'TFT', 'TTFF', 'TTTF', 'T'.repeat(9) + 'F', 'TT' + 'F'.repeat(8)])('%s é válido', (p: string) => {
    expect(validateChoiceOptions('multiple', opts(p))).toBeNull();
  });

  it.each([
    ['1 correta (seria single)', 'TFF'],
    ['todas corretas (trivial)', 'TTT'],
    ['nenhuma correta', 'FFF'],
    ['2 opções com 1 correta (n−1 = 1 < 2)', 'TF'],
    ['2 opções com 2 corretas', 'TT'],
    ['1 opção', 'T'],
    ['11 opções', 'TT' + 'F'.repeat(9)],
    ['10 opções todas corretas', 'T'.repeat(10)],
  ])('%s → invalid_options', (_l: string, p: string) => {
    expect(validateChoiceOptions('multiple', opts(p))).toBe(INVALID);
  });
});

describe('validateChoiceOptions: true_false (exatamente 2, 1 correta)', () => {
  it.each(['TF', 'FT'])('%s é válido', (p: string) => {
    expect(validateChoiceOptions('true_false', opts(p))).toBeNull();
  });

  it.each(['TT', 'FF', 'T', 'TFF', ''])('%s → invalid_options', (p: string) => {
    expect(validateChoiceOptions('true_false', opts(p))).toBe(INVALID);
  });
});

describe('validateChoiceOptions: essay (sem opções)', () => {
  it('0 opções é válido', () => {
    expect(validateChoiceOptions('essay', [])).toBeNull();
  });

  it.each(['T', 'F', 'TF'])('qualquer opção (%s) → invalid_options', (p: string) => {
    expect(validateChoiceOptions('essay', opts(p))).toBe(INVALID);
  });
});

describe('gradeChoice: igualdade de conjuntos, tudo ou nada', () => {
  it('mesma coleção → true, em qualquer ordem', () => {
    expect(gradeChoice(['a'], ['a'])).toBe(true);
    expect(gradeChoice(['a', 'b', 'c'], ['c', 'a', 'b'])).toBe(true);
    expect(gradeChoice(['b', 'a'], ['a', 'b'])).toBe(true);
  });

  it('subconjunto (acerto parcial) → false', () => {
    expect(gradeChoice(['a', 'b'], ['a'])).toBe(false);
    expect(gradeChoice(['a', 'b', 'c'], ['a', 'c'])).toBe(false);
  });

  it('superconjunto (marcar tudo) → false', () => {
    expect(gradeChoice(['a'], ['a', 'b'])).toBe(false);
    expect(gradeChoice(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
  });

  it('um id trocado com o mesmo tamanho → false', () => {
    expect(gradeChoice(['a', 'b'], ['a', 'c'])).toBe(false);
    expect(gradeChoice(['a'], ['b'])).toBe(false);
  });

  it('duplicatas na seleção não contam a mais', () => {
    expect(gradeChoice(['a'], ['a', 'a'])).toBe(true);
    expect(gradeChoice(['a', 'b'], ['a', 'a', 'b'])).toBe(true);
    // duplicata não pode "completar" o tamanho de um conjunto que falta elemento
    expect(gradeChoice(['a', 'b'], ['a', 'a'])).toBe(false);
  });

  it('seleção vazia → false', () => {
    expect(gradeChoice(['a'], [])).toBe(false);
    expect(gradeChoice([], [])).toBe(false);
  });

  it('não muta os arrays de entrada', () => {
    const correct = ['b', 'a'];
    const selected = ['a', 'b', 'a'];
    gradeChoice(correct, selected);
    expect(correct).toEqual(['b', 'a']);
    expect(selected).toEqual(['a', 'b', 'a']);
  });
});

describe('selectCountOf: nº de corretas só em multiple', () => {
  it('multiple → nº de corretas', () => {
    expect(selectCountOf('multiple', opts('TTF'))).toBe(2);
    expect(selectCountOf('multiple', opts('TFTFT'))).toBe(3);
  });

  it('single, true_false e essay → null', () => {
    expect(selectCountOf('single', opts('TFF'))).toBeNull();
    expect(selectCountOf('true_false', opts('TF'))).toBeNull();
    expect(selectCountOf('essay', [])).toBeNull();
  });
});
