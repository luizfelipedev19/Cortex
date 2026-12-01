import { describe, expect, it } from 'vitest';
import { validateNewCard } from './cardValidation';

describe('validateNewCard', () => {
  it('cloze sem lacuna', () => {
    expect(validateNewCard('cloze', 'texto', '')).toBe('cloze_without_deletions');
  });
  it('cloze válido', () => {
    expect(validateNewCard('cloze', '{{c1::a}} {{c2::b}}', '')).toBeNull();
  });
  it('cloze com lacunas demais', () => {
    const front = Array.from({ length: 101 }, (_, i) => `{{c${i + 1}::x}}`).join(' ');
    expect(validateNewCard('cloze', front, '')).toBe('too_many_cloze_deletions');
  });
  it('frente vazia', () => {
    expect(validateNewCard('basic', '  ', 'v')).toBe('empty_side');
  });
  it('reversível exige verso', () => {
    expect(validateNewCard('reversible', 'f', ' ')).toBe('empty_side');
    expect(validateNewCard('basic', 'f', '')).toBeNull();
  });
});
