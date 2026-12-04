import { describe, expect, it } from 'vitest';
import { dayKey, formatMinutes, monthGrid, shiftMonth } from './calendar';

describe('monthGrid', () => {
  it('semanas completas começando no domingo', () => {
    // Fev/2026 começa num domingo e tem 28 dias: exatamente 4 semanas.
    const g = monthGrid(2026, 1);
    expect(g).toHaveLength(28);
    expect(g[0]).toBe('2026-02-01');
    expect(g[27]).toBe('2026-02-28');
  });

  it('inclui dias do mês vizinho para completar as semanas', () => {
    // Jan/2026 começa numa quinta: 4 dias de dezembro antes.
    const g = monthGrid(2026, 0);
    expect(g[0]).toBe('2025-12-28');
    expect(g).toHaveLength(35);
    expect(g.length % 7).toBe(0);
    expect(g).toContain('2026-01-31');
  });

  it('mês que precisa de 6 semanas', () => {
    expect(monthGrid(2026, 7)).toHaveLength(42);
  });
});

describe('shiftMonth', () => {
  it('vira o ano nos dois sentidos', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });
});

describe('dayKey e formatMinutes', () => {
  it('formata a chave com zeros à esquerda', () => {
    expect(dayKey(new Date(2026, 2, 5))).toBe('2026-03-05');
  });
  it('formata minutos', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1 h');
    expect(formatMinutes(90)).toBe('1 h 30 min');
  });
});
