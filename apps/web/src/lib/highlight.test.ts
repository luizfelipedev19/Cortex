import { describe, expect, it } from 'vitest';
import { findMatches } from './highlight';

describe('findMatches', () => {
  it('ignora maiúsculas e acentos', () => {
    expect(findMatches('Armazenamento de Informação', 'informacao')).toEqual([[17, 27]]);
  });
  it('acha várias ocorrências', () => {
    expect(findMatches('ab ab', 'ab')).toEqual([[0, 2], [3, 5]]);
  });
  it('termo curto não casa', () => {
    expect(findMatches('abc', 'a')).toEqual([]);
  });
});
