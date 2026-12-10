import type { EngagementMetrics } from './achievements.js';

/** XP ganho por ação: a mesma tabela alimenta o total, o "+XP" na tela e os testes. */
export const XP = {
  review: 5,
  attempt: 6,
  correct: 4,
  studyMinute: 2,
  planTask: 15,
  exam: 80,
  examPassed: 120,
  note: 10,
  streakDay: 10,
} as const;

/** XP total, calculado a partir do que a pessoa já fez (não precisa de tabela própria). */
export function computeXp(m: EngagementMetrics): number {
  return (
    m.reviews * XP.review +
    m.attempts * XP.attempt +
    m.correctAttempts * XP.correct +
    Math.floor(m.studyMs / 60_000) * XP.studyMinute +
    m.planDone * XP.planTask +
    m.examsFinished * XP.exam +
    m.examsPassed * XP.examPassed +
    m.notes * XP.note +
    m.bestStreak * XP.streakDay
  );
}

/** XP acumulado necessário para ENTRAR no nível n (nível 1 = 0). Cresce de forma quadrática. */
export const xpForLevel = (n: number): number => 50 * n * (n - 1);

const TITLES: { from: number; title: string }[] = [
  { from: 1, title: 'Curioso' },
  { from: 3, title: 'Estudante' },
  { from: 5, title: 'Dedicado' },
  { from: 7, title: 'Focado' },
  { from: 10, title: 'Mestre dos Cards' },
  { from: 15, title: 'Estrategista' },
  { from: 20, title: 'Veterano' },
  { from: 30, title: 'Lenda do Estudo' },
  { from: 40, title: 'Sábio' },
  { from: 50, title: 'Mestre Supremo' },
  { from: 75, title: 'Mito' },
  { from: 100, title: 'Imortal' },
];

export const titleForLevel = (level: number): string =>
  [...TITLES].reverse().find((t) => level >= t.from)?.title ?? TITLES[0]!.title;

export interface LevelInfo {
  level: number;
  title: string;
  /** XP dentro do nível atual e o que falta para o próximo. */
  xpInLevel: number;
  xpForNext: number;
  /** 0 a 100. */
  pct: number;
}

export function levelFor(xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(xp));
  let level = 1;
  while (xpForLevel(level + 1) <= total) level++;
  const base = xpForLevel(level);
  const span = xpForLevel(level + 1) - base;
  const xpInLevel = total - base;
  return { level, title: titleForLevel(level), xpInLevel, xpForNext: span, pct: Math.round((xpInLevel / span) * 100) };
}
