import { describe, expect, it } from 'vitest';
import { detectDelimiter, escapeFormula, parseCsv, serializeCsvRow, unescapeFormula } from './csv.js';

const LIMITS = { maxRecords: 6000, maxFields: 50 };

type ParseResult = ReturnType<typeof parseCsv>;

function records(r: ParseResult): Array<{ line: number; cells: string[] }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r.records.map((rec) => ({ line: rec.line, cells: [...rec.cells] }));
}

function cells(text: string, opts: Parameters<typeof parseCsv>[1] = LIMITS): string[][] {
  return records(parseCsv(text, opts)).map((r) => r.cells);
}

function failure(r: ParseResult): { error: string; line: number } {
  if (r.ok) throw new Error(`esperava erro, veio ${JSON.stringify(r)}`);
  return { error: r.error, line: r.line };
}

function timed<T>(fn: () => T): { ms: number; value: T } {
  // Date.now: o shared não carrega @types/node (sem `performance` global).
  const t0 = Date.now();
  const value = fn();
  return { ms: Date.now() - t0, value };
}

describe('parseCsv: RFC 4180 (ADR 0003 §CSV v1)', () => {
  it('campos simples', () => {
    expect(cells('a,b,c\n1,2,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('todos os campos entre aspas', () => {
    expect(cells('"a","b"\r\n"1","2"\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('"" dentro de campo entre aspas vira uma aspa', () => {
    expect(cells('"diz ""oi""","x"\n')).toEqual([['diz "oi"', 'x']]);
    expect(cells('""""\n')).toEqual([['"']]);
  });

  it('vírgula, LF e CRLF dentro de campo entre aspas são literais', () => {
    expect(cells('"a,b","l1\nl2","m1\r\nm2"\n')).toEqual([['a,b', 'l1\nl2', 'm1\r\nm2']]);
  });

  it('BOM no início é removido', () => {
    expect(cells('﻿type,statement_md\n"x","y"\n')).toEqual([
      ['type', 'statement_md'],
      ['x', 'y'],
    ]);
    expect(cells('﻿"a"\r\n')).toEqual([['a']]);
  });

  it('CRLF e LF misturados', () => {
    expect(cells('a,b\r\nc,d\ne,f\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ]);
  });

  it('última linha sem quebra', () => {
    expect(cells('a,b\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(cells('"a","b"\r\n"c","d"')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('linhas vazias são ignoradas, sem deslocar a numeração física', () => {
    const r = records(parseCsv('a,b\n\nc,d\r\n\r\n\ne,f\n\n', LIMITS));
    expect(r).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 3, cells: ['c', 'd'] },
      { line: 6, cells: ['e', 'f'] },
    ]);
  });

  it('`line` é a linha física onde o registro começa (campo multilinha empurra o próximo)', () => {
    const text = 'h1,h2\r\n"a\r\nb\r\nc",x\r\n"y",z\r\n"p\nq",w\n"fim",k';
    const r = records(parseCsv(text, LIMITS));
    expect(r.map((x) => x.line)).toEqual([1, 2, 5, 6, 8]);
    expect(r[1]?.cells).toEqual(['a\r\nb\r\nc', 'x']);
    expect(r[3]?.cells).toEqual(['p\nq', 'w']);
  });

  it('delimiter ";"', () => {
    expect(cells('a;b;"c;d"\n1;"2,5";3\n', { ...LIMITS, delimiter: ';' })).toEqual([
      ['a', 'b', 'c;d'],
      ['1', '2,5', '3'],
    ]);
  });

  it('com delimiter ";" a vírgula é texto comum', () => {
    expect(cells('a,b;c\n', { ...LIMITS, delimiter: ';' })).toEqual([['a,b', 'c']]);
  });

  it('campo vazio entre delimitadores, no início e no fim', () => {
    expect(cells('a,,b\n')).toEqual([['a', '', 'b']]);
    expect(cells(',a,\n')).toEqual([['', 'a', '']]);
    expect(cells('"a","","b"\n')).toEqual([['a', '', 'b']]);
  });

  // Suposição (contrato do orquestrador): aspa no meio de campo SEM aspas é tolerada e mantida literal.
  it('aspa no meio de campo sem aspas é mantida literal (modo tolerante)', () => {
    expect(cells('a"b,c\n')).toEqual([['a"b', 'c']]);
    expect(cells('5" tela,x\n')).toEqual([['5" tela', 'x']]);
  });
});

describe('parseCsv: erros', () => {
  it('aspa sem fechar → unterminated_quote com a linha do início do campo', () => {
    expect(failure(parseCsv('a,b\n"x\ny,z\n', LIMITS))).toEqual({ error: 'unterminated_quote', line: 2 });
    expect(failure(parseCsv('a,b\r\nc,d\r\ne,"abc', LIMITS))).toEqual({ error: 'unterminated_quote', line: 3 });
  });

  it('unterminated_quote após registro multilinha usa a linha física', () => {
    expect(failure(parseCsv('"a\nb",c\n"d', LIMITS))).toEqual({ error: 'unterminated_quote', line: 3 });
  });

  it('maxRecords excedido → too_many_records', () => {
    const r = failure(parseCsv('a\nb\nc\nd\n', { maxRecords: 3, maxFields: 10 }));
    expect(r.error).toBe('too_many_records');
  });

  it('exatamente maxRecords é aceito', () => {
    expect(cells('a\nb\nc\n', { maxRecords: 3, maxFields: 10 })).toHaveLength(3);
  });

  it('maxFields excedido → too_many_fields na linha do registro', () => {
    expect(failure(parseCsv('a,b\nc,d,e\n', { maxRecords: 10, maxFields: 2 }))).toEqual({
      error: 'too_many_fields',
      line: 2,
    });
  });

  it('exatamente maxFields é aceito', () => {
    expect(cells('a,b,c\n', { maxRecords: 10, maxFields: 3 })).toEqual([['a', 'b', 'c']]);
  });
});

describe('parseCsv: desempenho linear contra entradas hostis (ADR 0003 §Riscos ReDoS)', () => {
  const HOSTILE: Array<[string, () => string]> = [
    ["'\"'.repeat(5_000_000)", () => '"'.repeat(5_000_000)],
    ["'\"a'.repeat(2_500_000)", () => '"a'.repeat(2_500_000)],
    ["'a,\"b'.repeat(1_000_000)", () => 'a,"b'.repeat(1_000_000)],
    ['5 MB numa linha sem delimitadores', () => 'x'.repeat(5_000_000)],
  ];

  it.each(HOSTILE)('%s termina em < 1000 ms sem lançar', (_l: string, make: () => string) => {
    const text = make();
    expect(text.length).toBeGreaterThanOrEqual(4_000_000);
    const t = timed(() => parseCsv(text, LIMITS));
    expect(t.ms).toBeLessThan(1000);
    expect(typeof t.value.ok).toBe('boolean');
  }, 15_000);

  it('5 MB sem delimitadores produz uma única célula íntegra', () => {
    const big = 'x'.repeat(5_000_000);
    const r = records(parseCsv(big, LIMITS));
    expect(r).toHaveLength(1);
    expect(r[0]?.cells[0]?.length).toBe(5_000_000);
  }, 15_000);
});

describe('serializeCsvRow', () => {
  it('todos os campos entre aspas, termina com CRLF', () => {
    expect(serializeCsvRow(['a', 'b'], ',')).toBe('"a","b"\r\n');
    expect(serializeCsvRow(['a', 'b'], ';')).toBe('"a";"b"\r\n');
  });

  it('aspas duplicadas e campo vazio entre aspas', () => {
    expect(serializeCsvRow(['diz "oi"', ''], ',')).toBe('"diz ""oi""",""\r\n');
  });

  it.each([',', ';'] as const)('ida e volta serialize → parse com delimiter %s', (d: ',' | ';') => {
    const row = ['simples', 'a,b', 'c;d', 'diz "oi"', 'l1\nl2', 'm1\r\nm2', '', '"', ' espaços ', '=1+1', 'Ação 😀'];
    const back = cells(serializeCsvRow(row, d), { ...LIMITS, delimiter: d });
    expect(back).toEqual([row]);
  });

  it('ida e volta de várias linhas preserva `line` físico', () => {
    const rows = [
      ['h1', 'h2'],
      ['a\r\nb', 'x'],
      ['y', ''],
    ];
    const text = rows.map((r) => serializeCsvRow(r, ',')).join('');
    const r = records(parseCsv(text, LIMITS));
    expect(r.map((x) => x.cells)).toEqual(rows);
    expect(r.map((x) => x.line)).toEqual([1, 2, 4]);
  });
});

describe('detectDelimiter', () => {
  it('conta "," e ";" fora de aspas', () => {
    expect(detectDelimiter('a,b,c')).toBe(',');
    expect(detectDelimiter('a;b;c')).toBe(';');
    expect(detectDelimiter('"a";"b";"c"')).toBe(';');
    expect(detectDelimiter('a;b,c;d')).toBe(';');
  });

  it('empate → ","', () => {
    expect(detectDelimiter('a,b;c')).toBe(',');
    expect(detectDelimiter('abc')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
  });

  it('";" dentro de aspas não conta', () => {
    expect(detectDelimiter('"a;b;c;d",e')).toBe(',');
    expect(detectDelimiter('"x,y,z";w;v')).toBe(';');
  });
});

describe('escapeFormula / unescapeFormula (ADR 0003 §Injeção de fórmula)', () => {
  it.each(['=1+1', '+x', '-item', '@u', '\tx', '\rx'])('escapeFormula prefixa "\'" em %j', (s: string) => {
    expect(escapeFormula(s)).toBe(`'${s}`);
  });

  it('texto normal e vazio ficam intactos', () => {
    expect(escapeFormula('normal')).toBe('normal');
    expect(escapeFormula('a=b')).toBe('a=b');
    expect(escapeFormula('')).toBe('');
    expect(escapeFormula("'x")).toBe("'x");
  });

  it('unescapeFormula remove o "\'" só quando seguido de gatilho', () => {
    expect(unescapeFormula("'=1")).toBe('=1');
    expect(unescapeFormula("'- item")).toBe('- item');
    expect(unescapeFormula("'x")).toBe("'x");
    expect(unescapeFormula("'")).toBe("'");
    expect(unescapeFormula('normal')).toBe('normal');
    expect(unescapeFormula('')).toBe('');
  });

  // "'=a" e "'-b" só voltam iguais se escapeFormula também proteger a aspa já existente
  // (senão unescape removeria a aspa original). Exigido pelo contrato do orquestrador.
  it.each(['=1+1', '-item', '+x', '@u', '\tx', '\rx', 'normal', '', "'=a", "'-b", "'x", 'a=b'])(
    'ida e volta unescape(escape(%j)) === original',
    (s: string) => {
      expect(unescapeFormula(escapeFormula(s))).toBe(s);
    },
  );

  it('após escapeFormula a célula nunca começa com gatilho', () => {
    for (const s of ['=1', '+1', '-1', '@1', '\t1', '\r1', "'=a"]) {
      expect(['=', '+', '-', '@', '\t', '\r']).not.toContain(escapeFormula(s).charAt(0));
    }
  });
});
