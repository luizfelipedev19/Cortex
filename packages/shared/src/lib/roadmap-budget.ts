import { DELIVERABLE_MINUTES, MIN_SLICE, MOCK_MINUTES, REVIEW_MINUTES } from './roadmap.js';
import type { SchedulePrefs } from './roadmap.js';

export interface BudgetInput {
  weeks: number;
  /** Dias de estudo por semana. */
  studyDays: number;
  dailyMinutes: number;
  prefs?: SchedulePrefs | undefined;
  /** Temas do fluxo principal (sem o bloco diário): cada um costuma ter 2 etapas, e cada etapa uma prova. */
  mainThemes: number;
}

export interface BudgetPlan {
  /** Minutos por dia do bloco paralelo (0 se não houver). */
  laneMinutesPerDay: number;
  /** Minutos totais do bloco paralelo (todos os dias do período). */
  laneMinutes: number;
  /** Minutos para o conteúdo do fluxo principal, já descontados revisões, provas, entregáveis e semanas de revisão. */
  mainMinutes: number;
  /** Semanas inteiras de revisão e simulado. */
  reviewWeeks: number;
  /** Semanas com conteúdo novo. */
  contentWeeks: number;
}

/**
 * Quanto tempo realmente sobra para estudar conteúdo: é o que a IA recebe como orçamento. Sem este desconto, o cronograma
 * passaria do prazo, porque revisões, provas de etapa, entregáveis e semanas de revisão também ocupam o tempo.
 */
export function planBudget(i: BudgetInput): BudgetPlan {
  const prefs = i.prefs ?? {};
  const days = Math.max(1, i.studyDays);
  const laneMin = prefs.lane ? Math.min(Math.max(MIN_SLICE, prefs.lane.minutesPerDay), Math.max(MIN_SLICE, i.dailyMinutes - MIN_SLICE)) : 0;
  const reviewEvery = prefs.reviewEveryWeeks && prefs.reviewEveryWeeks >= 2 ? Math.floor(prefs.reviewEveryWeeks) : 0;
  const reviewWeeks = reviewEvery ? Math.floor(i.weeks / reviewEvery) : 0;
  const contentWeeks = Math.max(1, i.weeks - reviewWeeks);
  const gross = (i.dailyMinutes - laneMin) * days * contentWeeks;
  const overhead =
    REVIEW_MINUTES * contentWeeks + // revisão da semana
    (prefs.weeklyDeliverable ? DELIVERABLE_MINUTES * contentWeeks : 0) +
    (reviewEvery ? 0 : MOCK_MINUTES * 2 * Math.max(1, i.mainThemes)); // ~2 etapas por tema, uma prova cada (sem semanas de revisão)
  return {
    laneMinutesPerDay: laneMin,
    laneMinutes: laneMin * days * i.weeks,
    mainMinutes: Math.max(Math.round(gross * 0.5), gross - overhead),
    reviewWeeks,
    contentWeeks,
  };
}
