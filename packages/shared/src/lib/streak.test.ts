import { describe, expect, it } from 'vitest';
import { computeStreak } from './streak.js';

const TODAY = '2026-11-30';

/** n dias consecutivos terminando em `last`, decrescentes (aritmética em UTC). */
function run(last: string, n: number): string[] {
  const base = new Date(`${last}T00:00:00Z`).getTime();
  return Array.from({ length: n }, (_, i) =>
    new Date(base - i * 86_400_000).toISOString().slice(0, 10),
  );
}

describe('computeStreak (ADR 0002 §Streak e tempo)', () => {
  it('sem dias → 0', () => {
    expect(computeStreak([], TODAY)).toBe(0);
  });

  it('só hoje → 1', () => {
    expect(computeStreak(['2026-11-30'], TODAY)).toBe(1);
  });

  it('só ontem → 1 (hoje ainda sem revisão, conta a partir de ontem)', () => {
    expect(computeStreak(['2026-11-29'], TODAY)).toBe(1);
  });

  it('nem hoje nem ontem → 0', () => {
    expect(computeStreak(['2026-11-28'], TODAY)).toBe(0);
    expect(computeStreak(['2026-11-28', '2026-11-27', '2026-11-26'], TODAY)).toBe(0);
  });

  it('hoje + ontem + anteontem → 3', () => {
    expect(computeStreak(['2026-11-30', '2026-11-29', '2026-11-28'], TODAY)).toBe(3);
  });

  it('ontem + anteontem, sem hoje → 2', () => {
    expect(computeStreak(['2026-11-29', '2026-11-28'], TODAY)).toBe(2);
  });

  it('buraco no meio para a contagem', () => {
    expect(computeStreak(['2026-11-30', '2026-11-29', '2026-11-27', '2026-11-26'], TODAY)).toBe(2);
    expect(computeStreak(['2026-11-29', '2026-11-28', '2026-11-26'], TODAY)).toBe(2);
    expect(computeStreak(['2026-11-30', '2026-11-28', '2026-11-27'], TODAY)).toBe(1);
  });

  it('duplicatas não contam duas vezes', () => {
    expect(computeStreak(['2026-11-30', '2026-11-30'], TODAY)).toBe(1);
    expect(
      computeStreak(['2026-11-30', '2026-11-30', '2026-11-29', '2026-11-29', '2026-11-28'], TODAY),
    ).toBe(3);
    expect(computeStreak(['2026-11-29', '2026-11-29', '2026-11-27'], TODAY)).toBe(1);
  });

  it('virada de mês', () => {
    expect(computeStreak(['2026-12-01', '2026-11-30', '2026-11-29'], '2026-12-01')).toBe(3);
    expect(computeStreak(['2026-11-30'], '2026-12-01')).toBe(1);
  });

  it('virada de ano', () => {
    expect(computeStreak(['2027-01-01', '2026-12-31', '2026-12-30'], '2027-01-01')).toBe(3);
    expect(computeStreak(['2026-12-31'], '2027-01-01')).toBe(1);
  });

  it('29/02 em ano bissexto (2028) é um dia real da sequência', () => {
    expect(computeStreak(['2028-03-01', '2028-02-29', '2028-02-28'], '2028-03-01')).toBe(3);
    expect(computeStreak(['2028-03-01', '2028-02-28'], '2028-03-01')).toBe(1);
    expect(computeStreak(['2028-02-29'], '2028-03-01')).toBe(1);
  });

  it('em ano não bissexto 28/02 → 01/03 é consecutivo', () => {
    expect(computeStreak(['2027-03-01', '2027-02-28'], '2027-03-01')).toBe(2);
    expect(computeStreak(['2027-03-01', '2027-02-27'], '2027-03-01')).toBe(1);
  });

  it('não é afetado por DST do fuso do processo (dias de mudança de horário)', () => {
    expect(computeStreak(['2026-03-09', '2026-03-08', '2026-03-07'], '2026-03-09')).toBe(3);
    expect(computeStreak(['2026-11-02', '2026-11-01', '2026-10-31'], '2026-11-02')).toBe(3);
    expect(computeStreak(['2018-11-05', '2018-11-04', '2018-11-03'], '2018-11-05')).toBe(3);
  });

  it('sequência longa (1000 dias, o TOP da query)', () => {
    expect(computeStreak(run(TODAY, 1000), TODAY)).toBe(1000);
    expect(computeStreak(run('2026-11-29', 1000), TODAY)).toBe(1000);
  });

  it('não muta o array recebido', () => {
    const days = ['2026-11-30', '2026-11-30', '2026-11-29'];
    const copy = [...days];
    computeStreak(days, TODAY);
    expect(days).toEqual(copy);
  });
});
