export interface PickCandidate {
  id: string;
  attempts: number;
  wrong: number;
}

/** Fisher–Yates; não muta o original. */
export function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Amostragem ponderada sem reposição (Efraimidis–Spirakis): chave = rng()^(1/w), pega as k maiores.
 * w = 1 + 4·score; score = 1 se nunca respondida, senão wrong/attempts.
 */
export function pickWeighted(cands: PickCandidate[], k: number, rng: () => number): string[] {
  if (k <= 0) return [];
  const keyed = cands.map((c, idx) => {
    const score = c.attempts === 0 ? 1 : c.wrong / c.attempts;
    return { id: c.id, idx, key: Math.pow(rng(), 1 / (1 + 4 * score)) };
  });
  keyed.sort((a, b) => b.key - a.key || a.idx - b.idx);
  return keyed.slice(0, k).map((x) => x.id);
}
