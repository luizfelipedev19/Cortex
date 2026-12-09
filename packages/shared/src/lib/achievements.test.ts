import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, longestStreak, progressOf } from './achievements.js';
import type { EngagementMetrics } from './achievements.js';

const zero: EngagementMetrics = {
  reviews: 0,
  attempts: 0,
  correctAttempts: 0,
  examsFinished: 0,
  examsPassed: 0,
  bestStreak: 0,
  studyMs: 0,
  notes: 0,
  planDone: 0,
};

describe('catálogo', () => {
  it('códigos únicos e metas positivas', () => {
    const codes = ACHIEVEMENTS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(ACHIEVEMENTS.every((a) => a.target > 0 && a.title && a.description)).toBe(true);
  });

  it('nada desbloqueado com métricas zeradas', () => {
    expect(ACHIEVEMENTS.some((a) => progressOf(a, zero).unlocked)).toBe(false);
  });
});

describe('progressOf', () => {
  const def = ACHIEVEMENTS.find((a) => a.code === 'reviews_100')!;

  it('progresso parcial não passa da meta e não desbloqueia', () => {
    expect(progressOf(def, { ...zero, reviews: 40 })).toEqual({ progress: 40, target: 100, unlocked: false });
  });

  it('desbloqueia ao atingir a meta e limita o progresso a ela', () => {
    expect(progressOf(def, { ...zero, reviews: 100 }).unlocked).toBe(true);
    expect(progressOf(def, { ...zero, reviews: 5000 })).toEqual({ progress: 100, target: 100, unlocked: true });
  });
});

describe('longestStreak', () => {
  it('lista vazia = 0', () => {
    expect(longestStreak([])).toBe(0);
  });

  it('acha a maior sequência, em qualquer ordem e com repetidos', () => {
    const days = ['2026-03-01', '2026-03-03', '2026-03-02', '2026-03-02', '2026-03-10', '2026-03-11'];
    expect(longestStreak(days)).toBe(3);
  });

  it('atravessa virada de mês e de ano', () => {
    expect(longestStreak(['2025-12-30', '2025-12-31', '2026-01-01'])).toBe(3);
    expect(longestStreak(['2026-02-28', '2026-03-01'])).toBe(2);
  });

  it('um único dia = 1', () => {
    expect(longestStreak(['2026-05-05'])).toBe(1);
  });
});
