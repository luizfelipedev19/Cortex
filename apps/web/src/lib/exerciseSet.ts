import type { QuestionSummary } from '@cortex/shared';

export type ExerciseScope = 'all' | 'unanswered' | 'missed';

export const SCOPE_LABEL: Record<ExerciseScope, string> = {
  all: 'Todas as questões',
  unanswered: 'Ainda não respondidas',
  missed: 'As que já errei',
};

/** A questão entra no escopo escolhido? "Errei" = já respondida e com pelo menos uma tentativa errada. */
export function inScope(q: Pick<QuestionSummary, 'stats'>, scope: ExerciseScope): boolean {
  const { attempts, correct } = q.stats;
  if (scope === 'unanswered') return attempts === 0;
  if (scope === 'missed') return attempts > 0 && correct < attempts;
  return true;
}

/** Sorteia até `count` ids (sem repetir) entre as questões do escopo; `rand` é injetável para testes. */
export function pickExercises(
  items: readonly QuestionSummary[],
  scope: ExerciseScope,
  count: number,
  rand: () => number = Math.random,
): string[] {
  const pool = items.filter((q) => inScope(q, scope)).map((q) => q.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, Math.max(0, count));
}

/** Tags hierárquicas ("aws|iam|scp") mostram só o último trecho; o texto completo fica no title. */
export function tagLabel(tag: string): string {
  const last = tag.split('|').filter(Boolean).pop();
  return last ?? tag;
}
