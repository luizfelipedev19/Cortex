import type { Roadmap } from '@cortex/shared';

const round5 = (n: number) => Math.round(n / 5) * 5;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const totalMinutes = (r: Roadmap): number => r.stages.reduce((n, s) => n + s.subjects.reduce((m, u) => m + u.topics.reduce((k, t) => k + t.minutes, 0), 0), 0);

/**
 * Ajusta os minutos ao tempo que a pessoa realmente tem. Modelos erram a conta com frequência (listas que levariam o
 * dobro do tempo, ou metade): se a soma fugir de ±20% do orçamento, escala tudo de forma proporcional.
 */
export function fitBudget(roadmap: Roadmap, budgetMinutes: number): { roadmap: Roadmap; scaled: boolean } {
  const total = totalMinutes(roadmap);
  if (total <= 0 || budgetMinutes <= 0) return { roadmap, scaled: false };
  const ratio = budgetMinutes / total;
  if (ratio >= 0.8 && ratio <= 1.2) return { roadmap, scaled: false };
  const k = clamp(ratio, 0.25, 4);
  return {
    scaled: true,
    roadmap: {
      ...roadmap,
      stages: roadmap.stages.map((s) => ({
        ...s,
        subjects: s.subjects.map((u) => ({ ...u, topics: u.topics.map((t) => ({ ...t, minutes: clamp(round5(t.minutes * k), 15, 600) })) })),
      })),
    },
  };
}

/** Nomes vagos demais para guiar o estudo ("Introdução", "Conceitos", "Fundamentos"…), sozinhos. */
const VAGUE = /^(introdu[cç][aã]o|conceitos?|fundamentos?|b[aá]sico|avan[cç]ado|geral|vis[aã]o geral|revis[aã]o|conclus[aã]o)( (a|ao|de|do|da|aos?|ao)?\s?[\wÀ-ú]+)?$/i;

export function isVagueTopic(name: string): boolean {
  return VAGUE.test(name.trim());
}

/** Quantos tópicos têm nome vago: serve para avisar a pessoa de que o roadmap veio genérico. */
export function countVague(r: Roadmap): number {
  return r.stages.reduce((n, s) => n + s.subjects.reduce((m, u) => m + u.topics.filter((t) => isVagueTopic(t.name)).length, 0), 0);
}
