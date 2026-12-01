import { describe, expect, it } from 'vitest';
import { keyToAction } from './reviewKeys';

describe('keyToAction', () => {
  it('espaço vira apenas antes de virar', () => {
    expect(keyToAction(' ', false, false)).toEqual({ kind: 'flip' });
    expect(keyToAction(' ', true, false)).toBeNull();
  });

  it('1–4 só valem depois de virar e mapeiam para 1/3/4/5', () => {
    expect(keyToAction('1', false, false)).toBeNull();
    expect(keyToAction('1', true, false)).toEqual({ kind: 'rate', rating: 1 });
    expect(keyToAction('2', true, false)).toEqual({ kind: 'rate', rating: 3 });
    expect(keyToAction('3', true, false)).toEqual({ kind: 'rate', rating: 4 });
    expect(keyToAction('4', true, false)).toEqual({ kind: 'rate', rating: 5 });
    expect(keyToAction('5', true, false)).toBeNull();
  });

  it('ignora teclas com foco em campo', () => {
    expect(keyToAction(' ', false, true)).toBeNull();
    expect(keyToAction('1', true, true)).toBeNull();
  });
});
