import { describe, expect, it } from 'vitest';
import type { EngagementMetrics } from './achievements.js';
import { XP, computeXp, levelFor, titleForLevel, xpForLevel } from './xp.js';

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

describe('computeXp', () => {
  it('zero atividade = zero XP', () => {
    expect(computeXp(zero)).toBe(0);
  });

  it('soma cada ação pelo seu peso', () => {
    const xp = computeXp({
      ...zero,
      reviews: 10,
      attempts: 4,
      correctAttempts: 3,
      studyMs: 90 * 60_000,
      planDone: 2,
      examsFinished: 1,
      examsPassed: 1,
      notes: 3,
      bestStreak: 5,
    });
    expect(xp).toBe(
      10 * XP.review + 4 * XP.attempt + 3 * XP.correct + 90 * XP.studyMinute + 2 * XP.planTask + XP.exam + XP.examPassed + 3 * XP.note + 5 * XP.streakDay,
    );
  });

  it('o tempo conta minutos inteiros', () => {
    expect(computeXp({ ...zero, studyMs: 59_999 })).toBe(0);
    expect(computeXp({ ...zero, studyMs: 60_000 })).toBe(XP.studyMinute);
  });
});

describe('levelFor', () => {
  it('começa no nível 1 com 0 XP', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, xpInLevel: 0, xpForNext: 100, pct: 0 });
  });

  it('sobe exatamente no limite do nível', () => {
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(299).level).toBe(2);
    expect(levelFor(300).level).toBe(3);
  });

  it('progresso dentro do nível em %', () => {
    // nível 2 vai de 100 a 300 (200 de largura)
    expect(levelFor(200)).toMatchObject({ level: 2, xpInLevel: 100, xpForNext: 200, pct: 50 });
  });

  it('XP negativo ou fracionado é tratado', () => {
    expect(levelFor(-50).level).toBe(1);
    expect(levelFor(100.9).level).toBe(2);
  });

  it('níveis crescem e os limites são estritamente crescentes', () => {
    for (let n = 1; n < 40; n++) expect(xpForLevel(n + 1)).toBeGreaterThan(xpForLevel(n));
  });

  it('títulos por faixa de nível', () => {
    expect(titleForLevel(1)).toBe('Curioso');
    expect(titleForLevel(4)).toBe('Estudante');
    expect(titleForLevel(10)).toBe('Mestre dos Cards');
    expect(titleForLevel(30)).toBe('Lenda do Estudo');
    expect(titleForLevel(99)).toBe('Mito');
  });
});
