import { describe, expect, it } from 'vitest';
import { shuffle } from './shuffle';

describe('shuffle', () => {
  it('é determinístico com rand injetado', () => {
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffle([1, 2, 3, 4], () => 0.999)).toEqual([1, 2, 3, 4]);
  });

  it('mantém o mesmo multiset', () => {
    const src = [5, 1, 1, 9, 3, 3, 3];
    const out = shuffle(src, () => 0.37);
    expect([...out].sort()).toEqual([...src].sort());
  });

  it('não muta o original', () => {
    const src = [1, 2, 3, 4, 5];
    const copy = [...src];
    const out = shuffle(src, () => 0.1);
    expect(src).toEqual(copy);
    expect(out).not.toBe(src);
  });

  it('lida com vazio e unitário', () => {
    expect(shuffle([])).toEqual([]);
    expect(shuffle([7])).toEqual([7]);
  });
});
