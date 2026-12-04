import type { TopicStatus } from '../schemas/taxonomy.js';

/** Item de card com `interval_days >= 21` conta como maduro. */
export const MATURE_INTERVAL_DAYS = 21;

/** Limiares (%) de "dominado" (RF-06.5). Comparados em inteiros, sem float. */
export const MASTERY_COVERAGE_PCT = 80;
export const MASTERY_ACCURACY_PCT = 80;
export const MASTERY_MATURE_PCT = 80;

export interface TopicStatusMetrics {
  questions: {
    total: number;
    /** Questões com ao menos uma tentativa. */
    attempted: number;
    /** Tentativas totais (histórico). */
    attempts: number;
    /** Questões cuja ÚLTIMA tentativa foi correta. */
    lastCorrect: number;
  };
  cards: {
    total: number;
    /** Itens com ao menos uma revisão. */
    reviewed: number;
    mature: number;
    /** Itens com state = 'review'. */
    inReview: number;
  };
  studyMs: number;
}

const atLeast = (part: number, whole: number, pct: number): boolean => part * 100 >= whole * pct;

export function deriveTopicStatus(m: TopicStatusMetrics): TopicStatus {
  const { questions: q, cards: c } = m;
  const hasStudy = m.studyMs > 0;
  if (q.attempts === 0 && c.reviewed === 0 && !hasStudy) return 'not_started';

  const hasContent = q.total > 0 || c.total > 0;
  if (hasContent) {
    const questionsOk =
      q.total === 0 ||
      (atLeast(q.attempted, q.total, MASTERY_COVERAGE_PCT) &&
        atLeast(q.lastCorrect, q.attempted, MASTERY_ACCURACY_PCT));
    const cardsOk = c.total === 0 || atLeast(c.mature, c.total, MASTERY_MATURE_PCT);
    if (questionsOk && cardsOk) return 'mastered';
  }

  if (q.attempts > 0 || c.inReview > 0) return 'reviewing';
  // Só sessões, ou cards ainda em aprendizado (sem item em 'review'): ainda estudando.
  return 'studying';
}

export interface WeakTopicRow {
  topicId: string;
  attempted: number;
  lastCorrect: number;
}

/**
 * Temas com `attempted >= minAttempted`, pela menor taxa de acerto da última tentativa.
 * Empate: mais questões tentadas primeiro (mais evidência), depois topicId (determinismo).
 */
export function weakTopics(rows: WeakTopicRow[], minAttempted = 3, limit = 10): string[] {
  return rows
    .filter((r) => r.attempted > 0 && r.attempted >= minAttempted)
    .sort((a, b) => {
      const diff = a.lastCorrect * b.attempted - b.lastCorrect * a.attempted;
      if (diff !== 0) return diff;
      if (a.attempted !== b.attempted) return b.attempted - a.attempted;
      return a.topicId < b.topicId ? -1 : a.topicId > b.topicId ? 1 : 0;
    })
    .slice(0, Math.max(0, limit))
    .map((r) => r.topicId);
}
