export interface EngagementMetrics {
  reviews: number;
  attempts: number;
  correctAttempts: number;
  examsFinished: number;
  examsPassed: number;
  bestStreak: number;
  studyMs: number;
  notes: number;
  planDone: number;
}

export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface AchievementDef {
  code: string;
  title: string;
  description: string;
  tier: AchievementTier;
  metric: keyof EngagementMetrics;
  target: number;
}

const HOUR = 3_600_000;

/** Catálogo fixo: o código identifica a conquista no banco; título e texto podem mudar à vontade. */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { code: 'first_review', title: 'Primeira revisão', description: 'Revise seu primeiro card.', tier: 'bronze', metric: 'reviews', target: 1 },
  { code: 'reviews_100', title: 'Memória em treino', description: 'Revise 100 cards.', tier: 'silver', metric: 'reviews', target: 100 },
  { code: 'reviews_1000', title: 'Mestre da repetição', description: 'Revise 1.000 cards.', tier: 'gold', metric: 'reviews', target: 1000 },

  { code: 'first_question', title: 'Primeira questão', description: 'Responda sua primeira questão.', tier: 'bronze', metric: 'attempts', target: 1 },
  { code: 'questions_100', title: 'Prática constante', description: 'Responda 100 questões.', tier: 'silver', metric: 'attempts', target: 100 },
  { code: 'correct_250', title: 'Mira certeira', description: 'Acerte 250 questões.', tier: 'gold', metric: 'correctAttempts', target: 250 },

  { code: 'first_exam', title: 'Hora da verdade', description: 'Conclua seu primeiro simulado.', tier: 'bronze', metric: 'examsFinished', target: 1 },
  { code: 'exams_5', title: 'Rotina de provas', description: 'Conclua 5 simulados.', tier: 'silver', metric: 'examsFinished', target: 5 },
  { code: 'exam_passed', title: 'Aprovado no simulado', description: 'Atinja a nota de aprovação em um simulado.', tier: 'gold', metric: 'examsPassed', target: 1 },

  { code: 'streak_3', title: 'Três dias seguidos', description: 'Estude 3 dias seguidos.', tier: 'bronze', metric: 'bestStreak', target: 3 },
  { code: 'streak_7', title: 'Semana completa', description: 'Estude 7 dias seguidos.', tier: 'silver', metric: 'bestStreak', target: 7 },
  { code: 'streak_30', title: 'Mês de foco', description: 'Estude 30 dias seguidos.', tier: 'gold', metric: 'bestStreak', target: 30 },

  { code: 'study_10h', title: '10 horas de estudo', description: 'Acumule 10 horas de estudo.', tier: 'bronze', metric: 'studyMs', target: 10 * HOUR },
  { code: 'study_50h', title: '50 horas de estudo', description: 'Acumule 50 horas de estudo.', tier: 'silver', metric: 'studyMs', target: 50 * HOUR },
  { code: 'study_100h', title: '100 horas de estudo', description: 'Acumule 100 horas de estudo.', tier: 'gold', metric: 'studyMs', target: 100 * HOUR },

  { code: 'first_note', title: 'Primeira anotação', description: 'Crie sua primeira nota.', tier: 'bronze', metric: 'notes', target: 1 },
  { code: 'notes_25', title: 'Base de conhecimento', description: 'Tenha 25 notas.', tier: 'silver', metric: 'notes', target: 25 },

  { code: 'plan_first', title: 'Seguindo o plano', description: 'Conclua uma tarefa do cronograma.', tier: 'bronze', metric: 'planDone', target: 1 },
  { code: 'plan_50', title: 'Plano em dia', description: 'Conclua 50 tarefas do cronograma.', tier: 'silver', metric: 'planDone', target: 50 },
] as const;

export interface AchievementProgress {
  progress: number;
  target: number;
  unlocked: boolean;
}

export function progressOf(def: AchievementDef, m: EngagementMetrics): AchievementProgress {
  const value = m[def.metric];
  return { progress: Math.min(value, def.target), target: def.target, unlocked: value >= def.target };
}

function prevDay(key: string): string {
  const [y, mo, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d - 1)).toISOString().slice(0, 10);
}

/** Maior sequência de dias consecutivos dentro de uma lista de dias (AAAA-MM-DD, qualquer ordem). */
export function longestStreak(days: string[]): number {
  const set = new Set(days);
  let best = 0;
  for (const day of set) {
    // Só conta a partir do início de cada sequência: O(n) no total.
    if (set.has(prevDay(day))) continue;
    let len = 0;
    for (let cur = day; set.has(cur); cur = new Date(Date.parse(`${cur}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
      len++;
    }
    best = Math.max(best, len);
  }
  return best;
}
