import { describe, expect, it } from 'vitest';
import {
  buildAttemptBody,
  canSubmitChoice,
  clampResponseMs,
  formatMs,
  keyToOptionIndex,
  toggleSelection,
} from './practiceLogic';

describe('toggleSelection', () => {
  it('single e true_false substituem a seleção', () => {
    expect(toggleSelection(['a'], 'b', 'single', null)).toEqual(['b']);
    expect(toggleSelection([], 'v', 'true_false', null)).toEqual(['v']);
  });

  it('multiple marca, desmarca e respeita o teto', () => {
    expect(toggleSelection(['a'], 'b', 'multiple', 2)).toEqual(['a', 'b']);
    expect(toggleSelection(['a', 'b'], 'c', 'multiple', 2)).toEqual(['a', 'b']);
    expect(toggleSelection(['a', 'b'], 'a', 'multiple', 2)).toEqual(['b']);
  });
});

describe('canSubmitChoice', () => {
  it('exige 1 em radio e exatamente selectCount em multiple', () => {
    expect(canSubmitChoice('single', [], null)).toBe(false);
    expect(canSubmitChoice('single', ['a'], null)).toBe(true);
    expect(canSubmitChoice('multiple', ['a'], 2)).toBe(false);
    expect(canSubmitChoice('multiple', ['a', 'b'], 2)).toBe(true);
  });
});

describe('keyToOptionIndex', () => {
  it('mapeia 1–9 para índice dentro do número de opções', () => {
    expect(keyToOptionIndex('1', 4)).toBe(0);
    expect(keyToOptionIndex('4', 4)).toBe(3);
    expect(keyToOptionIndex('5', 4)).toBeNull();
    expect(keyToOptionIndex('0', 4)).toBeNull();
    expect(keyToOptionIndex('a', 4)).toBeNull();
    expect(keyToOptionIndex('10', 10)).toBeNull();
  });
});

describe('buildAttemptBody', () => {
  const base = { attemptId: 'id', version: 3, startedAt: 1000, now: 3500 };

  it('opções: envia ids e responseMs', () => {
    expect(buildAttemptBody({ ...base, type: 'single', selectedOptionIds: ['a'] })).toEqual({
      attemptId: 'id',
      version: 3,
      responseMs: 2500,
      selectedOptionIds: ['a'],
    });
  });

  it('essay: envia selfAssessment e só inclui texto não vazio', () => {
    const b = buildAttemptBody({ ...base, type: 'essay', textAnswer: '  ', selfAssessment: true });
    expect(b.selfAssessment).toBe(true);
    expect(b.textAnswer).toBeUndefined();
    expect(b.selectedOptionIds).toBeUndefined();
    expect(buildAttemptBody({ ...base, type: 'essay', textAnswer: 'oi', selfAssessment: false }).textAnswer).toBe('oi');
  });

  it('limita responseMs a 3.600.000 e nunca negativo', () => {
    expect(clampResponseMs(0, 10_000_000)).toBe(3_600_000);
    expect(clampResponseMs(5000, 1000)).toBe(0);
  });
});

describe('formatMs', () => {
  it('formata faixas', () => {
    expect(formatMs(null)).toBe('—');
    expect(formatMs(450)).toBe('450 ms');
    expect(formatMs(12_400)).toBe('12 s');
    expect(formatMs(125_000)).toBe('2 min 5 s');
  });
});
