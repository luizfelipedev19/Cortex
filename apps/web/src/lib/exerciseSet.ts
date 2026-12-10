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

/**
 * Treino do dia: prioriza o que a pessoa já errou (mais erros primeiro) e os temas fracos; um pouco de sorteio
 * evita repetir sempre a mesma lista, e questões nunca respondidas entram por último como reforço.
 */
export function pickForTraining(
  items: readonly QuestionSummary[],
  weakTopicIds: ReadonlySet<string>,
  size: number,
  rand: () => number = Math.random,
): string[] {
  const scored = items
    .map((q) => {
      const errors = q.stats.attempts - q.stats.correct;
      const weak = q.topicId !== null && weakTopicIds.has(q.topicId) ? 3 : 0;
      const fresh = q.stats.attempts === 0 ? 1 : 0;
      return { id: q.id, topic: q.topicId, score: errors * 2 + weak + fresh * 0.5 + rand() * 1.5 };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score);

  // Alterna entre temas para o treino não ficar só em um assunto.
  const byTopic = new Map<string, string[]>();
  for (const x of scored) {
    const key = x.topic ?? 'sem-tema';
    byTopic.set(key, [...(byTopic.get(key) ?? []), x.id]);
  }
  const out: string[] = [];
  for (let round = 0; out.length < size; round++) {
    let any = false;
    for (const ids of byTopic.values()) {
      const id = ids[round];
      if (id === undefined) continue;
      any = true;
      if (out.length < size) out.push(id);
    }
    if (!any) break;
  }
  return out;
}

