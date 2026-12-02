import { describe, expect, it } from 'vitest';
import { normalizeSearch } from './search-text.js';

describe('normalizeSearch (ADR 0003 §Shared: NFD, remove \\p{M}, lowercase, colapsa espaços)', () => {
  it('remove acentos, baixa a caixa e colapsa espaços', () => {
    expect(normalizeSearch('Ação  Rápida')).toBe('acao rapida');
    expect(normalizeSearch('ÇÃO')).toBe('cao');
    expect(normalizeSearch('Ação')).toBe('acao');
  });

  it('tabs, LF e CRLF viram um único espaço; trim nas pontas', () => {
    expect(normalizeSearch('a\tb\nc\r\nd')).toBe('a b c d');
    expect(normalizeSearch('  \t x \n\n y \r\n ')).toBe('x y');
  });

  it('string vazia e só espaços → ""', () => {
    expect(normalizeSearch('')).toBe('');
    expect(normalizeSearch(' \t\r\n ')).toBe('');
  });

  it('entrada já decomposta (NFD) e composta (NFC) normalizam igual', () => {
    expect(normalizeSearch('á')).toBe('a');
    expect(normalizeSearch('á')).toBe('a');
    expect(normalizeSearch('ÉTICA')).toBe(normalizeSearch('ÉTICA'));
  });

  it('é idempotente', () => {
    const samples = ['Ação  Rápida', 'ÇÃO', '  Múltipla\tEscolha \n', '😀 Olá', '漢字 Ü', '', 'ﬁm'];
    for (const s of samples) {
      const once = normalizeSearch(s);
      expect(normalizeSearch(once)).toBe(once);
    }
  });

  it('emoji e CJK são preservados', () => {
    expect(normalizeSearch('😀 Olá')).toBe('😀 ola');
    expect(normalizeSearch('漢字')).toBe('漢字');
    expect(normalizeSearch('Café 漢字 😀')).toBe('cafe 漢字 😀');
  });

  it('ligadura "ﬁ" não precisa mudar (NFD não é NFKD), mas não pode sumir', () => {
    expect(['ﬁ', 'fi']).toContain(normalizeSearch('ﬁ'));
  });

  it('não altera texto já normalizado', () => {
    expect(normalizeSearch('abc 123 x-y')).toBe('abc 123 x-y');
  });
});
