import { isLaneTheme } from '@cortex/shared';
import type { Roadmap, RoadmapPrefs } from '@cortex/shared';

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

export const MAX_THEME_CALLS = 8;

/** Um tema por linha. Com 2 a 8 linhas gera-se um roadmap por tema; fora disso, uma chamada só. */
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

/** Rótulo curto para prefixar etapas e montar o título: até ~28 caracteres, cortando em palavra inteira. */
export function shortLabel(line: string): string {
  const base = themeLabel(line).replace(/\s+(n[ií]vel|avan[cç]ad[oa]|pleno|j[uú]nior|s[eê]nior)\b.*$/i, '').trim() || themeLabel(line);
  if (base.length <= 28) return base;
  const cut = base.slice(0, 28);
  return cut.slice(0, Math.max(1, cut.lastIndexOf(' '))).trim();
}

/** Tira "Etapa 1 — " do começo e encurta títulos enormes sem cortar palavra no meio. */
export function tidyTitle(title: string, max = 100): string {
  const t = title.replace(/^\s*etapa\s*\d+\s*[—–:-]\s*/i, '').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(1, cut.lastIndexOf(' ')))}…`;
}

/** Título do roadmap com os primeiros temas e "e mais N". */
export function roadmapTitle(labels: string[]): string {
  const shown = labels.slice(0, 3).join(', ');
  return `Roadmap: ${shown}${labels.length > 3 ? ` e mais ${labels.length - 3}` : ''}`.slice(0, 120);
}

/** Junta os roadmaps por tema, na ordem em que a pessoa listou; cada etapa leva o nome do tema. */
export function mergeRoadmaps(title: string, parts: { label: string; roadmap: Roadmap }[]): Roadmap {
  return {
    title: title.slice(0, 120),
    stages: parts.flatMap(({ label, roadmap }) =>
      roadmap.stages.map((s) => {
        const clean = tidyTitle(s.title, 90);
        return { ...s, theme: label.slice(0, 60), title: (clean.toLowerCase().includes(label.toLowerCase()) ? clean : `${label}: ${clean}`).slice(0, 120) };
      }),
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

const clampInt = (v: unknown, min: number, max: number): number | null => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== '' ? Math.min(max, Math.max(min, n)) : null;
};

/**
 * Limpa as preferências de agenda (entendidas do texto ou vindas da tela): o tema do bloco diário precisa ser um dos
 * temas listados (usa o nome canônico dele); números ficam nos limites; o resto que não for claro vira "não pedido".
 */
export function normalizePrefs(raw: unknown, labels: string[]): RoadmapPrefs {
  const o = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: RoadmapPrefs = {};
  const lane = typeof o.lane === 'object' && o.lane !== null ? (o.lane as Record<string, unknown>) : null;
  if (lane && typeof lane.theme === 'string') {
    const label = labels.find((l) => isLaneTheme(l, lane.theme as string));
    if (label) out.lane = { theme: label.slice(0, 60), minutesPerDay: clampInt(lane.minutesPerDay, 10, 180) ?? 20 };
  }
  const max = clampInt(o.maxThemesPerWeek, 1, 8);
  if (max !== null) out.maxThemesPerWeek = max;
  const review = clampInt(o.reviewEveryWeeks, 2, 12);
  if (review !== null) out.reviewEveryWeeks = review;
  if (o.weeklyDeliverable === true) out.weeklyDeliverable = true;
  return out;
}

/** Frase curta com o que foi entendido, para a pessoa conferir. */
export function prefsNote(p: RoadmapPrefs): string | null {
  const parts = [
    p.lane && `bloco diário de ${p.lane.theme} (${p.lane.minutesPerDay} min por dia)`,
    p.maxThemesPerWeek && `no máximo ${p.maxThemesPerWeek} ${p.maxThemesPerWeek === 1 ? 'tema' : 'temas'} por semana`,
    p.reviewEveryWeeks && `semana de revisão e simulado a cada ${p.reviewEveryWeeks} semanas`,
    p.weeklyDeliverable && 'entregável prático toda semana',
  ].filter(Boolean);
  return parts.length ? `Entendi do seu texto: ${parts.join('; ')}. Confira em "Como o cronograma será montado".` : null;
}
