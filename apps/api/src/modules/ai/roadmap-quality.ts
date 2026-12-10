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

const MAX_THEME_CALLS = 6;

/** Um tema por linha. Com 2 a 6 linhas gera-se um roadmap por tema; fora disso, uma chamada só. */
export function splitThemes(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [text.trim()];
  return lines.length <= MAX_THEME_CALLS ? lines : [...lines.slice(0, MAX_THEME_CALLS - 1), lines.slice(MAX_THEME_CALLS - 1).join('; ')];
}

/** Nome curto do tema: o que vem antes de ":" ou "(" na linha. */
export function themeLabel(line: string): string {
  const head = line.split(/[:(–—]/)[0]!.trim();
  return (head || line).slice(0, 40).trim();
}

/** Junta os roadmaps por tema, na ordem em que a pessoa listou; cada etapa leva o nome do tema. */
export function mergeRoadmaps(title: string, parts: { label: string; roadmap: Roadmap }[]): Roadmap {
  return {
    title: title.slice(0, 120),
    stages: parts.flatMap(({ label, roadmap }) =>
      roadmap.stages.map((s) => ({ ...s, title: (s.title.toLowerCase().includes(label.toLowerCase()) ? s.title : `${label}: ${s.title}`).slice(0, 120) })),
    ),
  };
}

const MIN_HOURS_PER_THEME = { beginner: 8, intermediate: 10, advanced: 12 } as const;

/** Avisa quando o tempo total é curto para o escopo (horas por tema abaixo do mínimo para o nível). */
export function realismNote(budgetMinutes: number, themes: number, level: keyof typeof MIN_HOURS_PER_THEME): string | null {
  const hours = budgetMinutes / 60;
  const min = MIN_HOURS_PER_THEME[level];
  if (hours / Math.max(1, themes) >= min) return null;
  const shown = Math.round(hours * 10) / 10;
  return `${shown} h no total para ${themes} ${themes === 1 ? 'tema' : 'temas'} é pouco para o escopo (o ideal seria pelo menos ${min * themes} h). Considere mais semanas, mais minutos por dia ou menos temas.`;
}
