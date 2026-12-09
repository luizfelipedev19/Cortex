import { describe, expect, it } from 'vitest';
import { interleave, queuePosition } from './trainQueue';

describe('interleave', () => {
  it('alterna entre os temas e respeita o tamanho', () => {
    expect(interleave([['a1', 'a2', 'a3'], ['b1', 'b2']], 4)).toEqual(['a1', 'b1', 'a2', 'b2']);
  });
  it('não repete ids que aparecem em mais de um tema', () => {
    expect(interleave([['x', 'a'], ['x', 'b']], 10)).toEqual(['x', 'a', 'b']);
  });
  it('lista vazia gera fila vazia', () => {
    expect(interleave([[], []], 5)).toEqual([]);
  });
});

describe('queuePosition', () => {
  it('informa posição e próxima', () => {
    expect(queuePosition(['a', 'b', 'c'], 'b')).toEqual({ index: 1, total: 3, next: 'c' });
    expect(queuePosition(['a', 'b'], 'b')).toEqual({ index: 1, total: 2, next: null });
  });
  it('null fora da fila', () => {
    expect(queuePosition(['a'], 'z')).toBeNull();
  });
});
