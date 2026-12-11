import { describe, expect, it } from 'vitest';
import { summarizeBudget } from './roadmapBudget';

const base = { level: 'intermediate' as const, weeks: 8, weekdays: 5, minutes: 60 };

describe('summarizeBudget', () => {
  it('calcula as horas e conta um tema por linha (até 6)', () => {
    expect(summarizeBudget({ ...base, subjects: 'Linux' })).toMatchObject({ hours: 40, themes: 1, warning: null });
    expect(summarizeBudget({ ...base, subjects: 'A\nB\nC' }).themes).toBe(3);
    expect(summarizeBudget({ ...base, subjects: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10' }).themes).toBe(8);
  });

  it('linhas vazias e uma linha só valem um tema', () => {
    expect(summarizeBudget({ ...base, subjects: 'A\n\n\n' }).themes).toBe(1);
  });

  it('avisa quando o tempo é curto para o escopo', () => {
    const s = summarizeBudget({ ...base, subjects: 'A\nB\nC\nD\nE\nF' });
    expect(s.hours).toBe(40);
    expect(s.warning).toContain('pouco');
    expect(s.warning).toContain('pelo menos 60 h');
    expect(summarizeBudget({ ...base, level: 'beginner', subjects: 'A\nB' }).warning).toBeNull();
  });
});
