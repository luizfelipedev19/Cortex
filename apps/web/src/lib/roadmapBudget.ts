export type Level = 'beginner' | 'intermediate' | 'advanced';

const MIN_HOURS_PER_THEME: Record<Level, number> = { beginner: 8, intermediate: 10, advanced: 12 };
const MAX_THEME_CALLS = 6;

export interface BudgetSummary {
  /** Horas de estudo no total (semanas × dias × minutos). */
  hours: number;
  /** Temas (uma linha cada, no máximo 6): cada um vira uma chamada de IA. */
  themes: number;
  /** Aviso quando o tempo é curto para o escopo; null se estiver bom. */
  warning: string | null;
}

/** Resumo do tempo que a pessoa tem, usado antes de gerar. A regra de aviso é a mesma que o servidor aplica ao gerar. */
export function summarizeBudget(input: { subjects: string; level: Level; weeks: number; weekdays: number; minutes: number }): BudgetSummary {
  const lines = input.subjects.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).length;
  const themes = lines < 2 ? 1 : Math.min(lines, MAX_THEME_CALLS);
  const hours = Math.round(((input.weeks * input.weekdays * input.minutes) / 60) * 10) / 10;
  const min = MIN_HOURS_PER_THEME[input.level] * themes;
  const warning = hours >= min ? null : `${hours} h no total para ${themes} ${themes === 1 ? 'tema' : 'temas'} é pouco: o ideal seria pelo menos ${min} h. Aumente as semanas ou os minutos por dia, ou reduza os temas.`;
  return { hours, themes, warning };
}
