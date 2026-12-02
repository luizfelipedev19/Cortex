import { describe, expect, it } from 'vitest';
import { normalizeSearch } from '@cortex/shared';
import { markdownPreview } from '../src/lib/preview.js';
import { deriveQuestionFields } from '../src/lib/question-derived.js';

// Contrato: docs/adr/0003-mvp2.md (lib/preview.ts → markdownPreview; lib/question-derived.ts →
// {preview, searchText, statementHash}) + endurecimento: o preview deve ser linear no tamanho da
// entrada. Bug de referência: ≈260 ms por enunciado de 20.000 chars (quadrático).

const HOSTILE: Array<[string, string]> = [
  ["'<' × 20000", '<'.repeat(20_000)],
  ["'[' × 20000", '['.repeat(20_000)],
  ["'![' × 10000", '!['.repeat(10_000)],
  ["'[a](' × 6666", '[a]('.repeat(6666)],
  ["'<a' × 10000", '<a'.repeat(10_000)],
  ["'`' × 20000", '`'.repeat(20_000)],
  ["'\\n- ' × 5000", '\n- '.repeat(5000)],
];

const timed = <T>(fn: () => T): { ms: number; out: T } => {
  const t0 = Date.now();
  const out = fn();
  return { ms: Date.now() - t0, out };
};

// Aquece o JIT para a primeira medição não pagar compilação.
markdownPreview('**aquecimento** [x](y) <b>z</b>');

describe('markdownPreview: desempenho com entradas hostis', () => {
  it.each(HOSTILE)('%s → < 50 ms e saída ≤ 160 chars', (_n, input) => {
    const { ms, out } = timed(() => markdownPreview(input));
    expect(typeof out).toBe('string');
    expect(out.length).toBeLessThanOrEqual(160);
    expect(ms).toBeLessThan(50);
  });

  it.each(HOSTILE)('%s: 100 chamadas seguidas somam < 2 s', (_n, input) => {
    const { ms } = timed(() => {
      for (let i = 0; i < 100; i++) markdownPreview(input);
    });
    expect(ms).toBeLessThan(2000);
  });
});

describe('markdownPreview: comportamento preservado', () => {
  it('remove **negrito**', () => {
    expect(markdownPreview('um **negrito** aqui')).toBe('um negrito aqui');
  });

  it('remove marcador de título', () => {
    expect(markdownPreview('# Título\n\ncorpo')).toBe('Título corpo');
  });

  it('link [texto](url) → texto', () => {
    expect(markdownPreview('veja [o texto](https://exemplo.com/a) depois')).toBe(
      'veja o texto depois',
    );
  });

  it('imagem ![alt](u) → alt', () => {
    expect(markdownPreview('antes ![legenda](img.png) depois')).toBe('antes legenda depois');
  });

  it('tags HTML <b>x</b> → x', () => {
    expect(markdownPreview('a <b>x</b> b')).toBe('a x b');
  });

  it('remove as cercas ```', () => {
    const out = markdownPreview('intro\n```ts\nconst a = 1;\n```\nfim');
    expect(out).not.toContain('```');
    expect(out).toContain('intro');
    expect(out).toContain('fim');
  });

  it('colapsa espaços e quebras de linha', () => {
    expect(markdownPreview('  a   \n\n\t b  ')).toBe('a b');
  });

  it('texto vazio → ""', () => {
    expect(markdownPreview('')).toBe('');
  });

  it('nunca passa de 160 chars', () => {
    expect(markdownPreview('x'.repeat(5000)).length).toBeLessThanOrEqual(160);
  });

  it('enunciado longo de prosa (10.000 chars) → exatamente os primeiros 160 chars normalizados', () => {
    const words = ['lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit'];
    let prose = '';
    for (let i = 0; prose.length < 10_000; i++) {
      prose += words[i % words.length]! + (i % 7 === 6 ? '\n' : i % 5 === 4 ? '  ' : ' ');
    }
    prose = prose.slice(0, 10_000);
    const normalized = prose.replace(/\s+/g, ' ').trim();
    const expected = normalized.slice(0, 160);
    expect(markdownPreview(prose)).toBe(expected);
  });
});

describe('deriveQuestionFields', () => {
  const base = {
    statementMd: '# Questão de **AÇÃO** rápida\n\nQual é a [resposta](http://x)?',
    optionsMd: ['Opção Única', 'Coração'],
    answerMd: null,
    explanationMd: 'Explicação',
    source: 'Banca Ênfase',
  };

  it('preview ≤ 200, searchText normalizado e statementHash de 64 hex', () => {
    const d = deriveQuestionFields(base);
    expect(d.preview.length).toBeLessThanOrEqual(200);
    expect(d.preview).toContain('AÇÃO');
    expect(d.searchText).toBe(d.searchText.toLowerCase());
    expect(d.searchText).toBe(normalizeSearch(d.searchText));
    expect(d.searchText).not.toMatch(/\p{M}/u);
    expect(d.searchText).toContain('acao');
    expect(d.searchText).toContain('coracao');
    expect(d.statementHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('statementHash é determinístico', () => {
    expect(deriveQuestionFields(base).statementHash).toBe(deriveQuestionFields(base).statementHash);
  });

  it.each(HOSTILE)('enunciado hostil %s → < 100 ms', (_n, input) => {
    const { ms, out } = timed(() =>
      deriveQuestionFields({
        statementMd: input,
        optionsMd: [input.slice(0, 4000), 'b'],
        answerMd: input,
        explanationMd: input,
        source: null,
      }),
    );
    expect(out.preview.length).toBeLessThanOrEqual(200);
    expect(out.statementHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ms).toBeLessThan(100);
  });
});
