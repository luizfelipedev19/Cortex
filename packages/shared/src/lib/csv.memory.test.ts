import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import type { CsvParseResult } from './csv.js';

// Contrato: docs/adr/0003-mvp2.md (CSV v1, RFC 4180; content ≤ 5.000.000 chars) + endurecimento:
// parseCsv linear em tempo e memória para células gigantes (sem cadeia de concatenações char a char).

const LIMITS = { maxRecords: 100_000, maxFields: 1000 };
const MB5 = 5_000_000;

function ok(r: CsvParseResult): Array<{ line: number; cells: string[] }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${r.error} na linha ${r.line}`);
  return r.records;
}

const timed = <T>(fn: () => T): { ms: number; out: T } => {
  const t0 = Date.now();
  const out = fn();
  return { ms: Date.now() - t0, out };
};

describe('parseCsv: entradas grandes (comportamento e tempo)', () => {
  it('célula de 5 MB sem aspas → 1 registro, 1 célula, mesmo comprimento, < 1500 ms', () => {
    const text = 'x'.repeat(MB5);
    const { ms, out } = timed(() => parseCsv(text, LIMITS));
    const recs = ok(out);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.cells).toHaveLength(1);
    expect(recs[0]!.cells[0]!.length).toBe(MB5);
    expect(recs[0]!.cells[0] === text).toBe(true);
    expect(ms).toBeLessThan(1500);
  });

  it('célula de 5 MB entre aspas → 1 registro, 1 célula sem as aspas, < 1500 ms', () => {
    const inner = 'y'.repeat(MB5 - 2);
    const { ms, out } = timed(() => parseCsv(`"${inner}"`, LIMITS));
    const recs = ok(out);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.cells).toHaveLength(1);
    expect(recs[0]!.cells[0]!.length).toBe(inner.length);
    expect(recs[0]!.cells[0] === inner).toBe(true);
    expect(ms).toBeLessThan(1500);
  });

  it('5000 linhas × 1 KB → 5000 registros com a célula íntegra e a linha física certa, < 1500 ms', () => {
    const cell = 'z'.repeat(1024);
    const text = Array.from({ length: 5000 }, (_, i) => `${i},${cell}`).join('\r\n');
    const { ms, out } = timed(() => parseCsv(text, LIMITS));
    const recs = ok(out);
    expect(recs).toHaveLength(5000);
    for (let i = 0; i < 5000; i++) {
      const r = recs[i]!;
      expect(r.line).toBe(i + 1);
      expect(r.cells).toHaveLength(2);
      expect(r.cells[0]).toBe(String(i));
      expect(r.cells[1]!.length).toBe(1024);
    }
    expect(ms).toBeLessThan(1500);
  });

  it('"" dentro de campo longo vira uma aspa, preservada na posição', () => {
    const a = 'a'.repeat(1_500_000);
    const b = 'b'.repeat(1_500_000);
    const text = `"${a}""${b}""",fim\r\n`;
    const { ms, out } = timed(() => parseCsv(text, LIMITS));
    const recs = ok(out);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.cells).toHaveLength(2);
    const c = recs[0]!.cells[0]!;
    expect(c.length).toBe(a.length + b.length + 2);
    expect(c === `${a}"${b}"`).toBe(true);
    expect(recs[0]!.cells[1]).toBe('fim');
    expect(ms).toBeLessThan(1500);
  });

  it('CRLF e LF dentro de aspas em campo longo são preservados; próximo registro na linha física certa', () => {
    const p = 'p'.repeat(1_000_000);
    const q = 'q'.repeat(1_000_000);
    const r = 'r'.repeat(1_000_000);
    const text = `"${p}\r\n${q}\n${r}",x\r\nnext,y\n`;
    const { ms, out } = timed(() => parseCsv(text, LIMITS));
    const recs = ok(out);
    expect(recs).toHaveLength(2);
    expect(recs[0]!.line).toBe(1);
    expect(recs[0]!.cells).toHaveLength(2);
    expect(recs[0]!.cells[0] === `${p}\r\n${q}\n${r}`).toBe(true);
    expect(recs[0]!.cells[1]).toBe('x');
    expect(recs[1]).toEqual({ line: 4, cells: ['next', 'y'] });
    expect(ms).toBeLessThan(1500);
  });
});

// O shared não tem @types/node: acesso por globalThis com guarda; sem memoryUsage, pula.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = globalThis as any;
const memoryUsage: (() => { heapUsed: number }) | undefined =
  typeof g.process?.memoryUsage === 'function' ? () => g.process.memoryUsage() : undefined;
const gc: (() => void) | undefined = typeof g.gc === 'function' ? () => g.gc() : undefined;

function heapDelta(input: string): { delta: number; keep: unknown } {
  gc?.();
  const before = memoryUsage!().heapUsed;
  const keep = parseCsv(input, LIMITS);
  gc?.();
  // Mede com o resultado ainda vivo: uma célula em cadeia de concatenações pesa muito mais que 5 MB.
  const after = memoryUsage!().heapUsed;
  return { delta: after - before, keep };
}

describe.skipIf(memoryUsage === undefined)('parseCsv: memória', () => {
  const LIMIT = 80 * 1024 * 1024;

  it('5 MB sem aspas → heapUsed cresce < 80 MB', () => {
    const text = 'x'.repeat(MB5);
    const { delta, keep } = heapDelta(text);
    expect(ok(keep as CsvParseResult)[0]!.cells[0]!.length).toBe(MB5);
    expect(delta).toBeLessThan(LIMIT);
  });

  it('5 MB entre aspas → heapUsed cresce < 80 MB', () => {
    const text = `"${'y'.repeat(MB5 - 2)}"`;
    const { delta, keep } = heapDelta(text);
    expect(ok(keep as CsvParseResult)[0]!.cells[0]!.length).toBe(MB5 - 2);
    expect(delta).toBeLessThan(LIMIT);
  });
});
