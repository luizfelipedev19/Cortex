import type { TopicStatus } from '../schemas/taxonomy.js';

export type PlanKind = 'study' | 'review' | 'mock';

export interface PlanTopicInput {
  id: string;
  name: string;
  /** Peso do tema na prova (percentual do domínio dividido entre seus temas). */
  weight: number;
  status: TopicStatus;
  weak: boolean;
}

export interface PlanInput {
  /** AAAA-MM-DD no fuso do usuário. */
  today: string;
  examDate: string;
  dailyMinutes: number;
  /** Dias da semana de estudo (0 = domingo … 6 = sábado). */
  weekdays: number[];
  topics: PlanTopicInput[];
  /** Questões cadastradas na trilha: sem um mínimo, não há o que usar num simulado. */
  questionCount: number;
}

export interface PlanDraftItem {
  date: string;
  kind: PlanKind;
  topicId: string | null;
  title: string;
  minutes: number;
}

export interface PlanResult {
  items: PlanDraftItem[];
  /** Temas que não couberam no tempo disponível. */
  skippedTopics: number;
  /** Dias de estudo disponíveis até a prova (sem contar simulados). */
  studyDays: number;
  /** Simulados deixaram de ser agendados por falta de questões na trilha. */
  needsQuestions: boolean;
}

const UNIT = 15;
const MAX_UNITS_PER_BLOCK = 3;
const MOCK_MIN_MINUTES = 90;
/** Mínimo de questões na trilha para o plano marcar simulados. */
export const MIN_MOCK_QUESTIONS = 10;
/** Simulados só entram nas últimas semanas antes da prova. */
const MOCK_WINDOW_DAYS = 56;
const DAY_MS = 86_400_000;

const STATUS_NEED: Record<TopicStatus, number> = {
  not_started: 1,
  studying: 0.8,
  reviewing: 0.4,
  mastered: 0.1,
};

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Distribui `total` unidades proporcionalmente aos pesos (maior resto), sem passar do total. */
function apportion(total: number, shares: number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return shares.map(() => 0);
  const exact = shares.map((s) => (total * s) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e), share: shares[i]! }))
    .sort((a, b) => b.frac - a.frac || b.share - a.share);
  for (const { i } of order) {
    if (left <= 0) break;
    if (shares[i]! > 0) {
      out[i]!++;
      left--;
    }
  }
  return out;
}

/**
 * Monta um cronograma da data de hoje até a véspera da prova: mais tempo para temas pesados e
 * fracos, uma fase final de revisão e um simulado a cada 7 dias contando de 3 dias antes da prova.
 * Pura e determinística: a mesma entrada gera sempre o mesmo plano.
 */
export function buildStudyPlan(input: PlanInput): PlanResult {
  const today = toMs(input.today);
  const exam = toMs(input.examDate);
  const dailyUnits = Math.floor(input.dailyMinutes / UNIT);
  const weekdays = new Set(input.weekdays);
  const empty: PlanResult = { items: [], skippedTopics: 0, studyDays: 0, needsQuestions: false };
  if (!(exam > today) || dailyUnits < 1 || weekdays.size === 0) return empty;

  const days: string[] = [];
  for (let t = today; t < exam; t += DAY_MS) {
    if (weekdays.has(new Date(t).getUTCDay())) days.push(fromMs(t));
  }
  if (days.length === 0) return empty;
  const daySet = new Set(days);

  // Simulados: 3 dias antes da prova e a cada 7 dias para trás, só na janela final
  // (ajusta para o dia de estudo anterior) e só se a trilha tiver questões.
  const mockDays = new Set<string>();
  const wantsMocks = days.length >= 7;
  const hasQuestions = input.questionCount >= MIN_MOCK_QUESTIONS;
  if (wantsMocks && hasQuestions) {
    for (let t = exam - 3 * DAY_MS; t >= today && t >= exam - MOCK_WINDOW_DAYS * DAY_MS; t -= 7 * DAY_MS) {
      for (let back = 0; back < 3; back++) {
        const d = fromMs(t - back * DAY_MS);
        if (toMs(d) >= today && daySet.has(d) && !mockDays.has(d)) {
          mockDays.add(d);
          break;
        }
      }
    }
  }

  const free = days.filter((d) => !mockDays.has(d));
  const reviewCount = free.length >= 6 ? Math.min(3, Math.floor(free.length * 0.2)) : 0;
  const studyDayList = free.slice(0, free.length - reviewCount);
  const reviewDayList = free.slice(free.length - reviewCount);

  const topics = [...input.topics].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const need = topics.map((t) => Math.max(t.weight, 1) * (STATUS_NEED[t.status] + (t.weak ? 0.5 : 0)));
  const alloc = apportion(studyDayList.length * dailyUnits, need);
  const remaining = alloc.slice();
  const skippedTopics = alloc.filter((u) => u === 0).length;

  const items: PlanDraftItem[] = [];
  const kindOf = (t: PlanTopicInput): PlanKind =>
    t.status === 'reviewing' || t.status === 'mastered' ? 'review' : 'study';
  const titleOf = (k: PlanKind, t: PlanTopicInput) => `${k === 'study' ? 'Estudar' : 'Revisar'}: ${t.name}`;

  for (const date of studyDayList) {
    let budget = dailyUnits;
    const used = new Set<number>();
    while (budget > 0) {
      let pick = -1;
      for (let i = 0; i < topics.length; i++) {
        if (remaining[i]! <= 0 || used.has(i)) continue;
        if (pick === -1 || remaining[i]! > remaining[pick]! || (remaining[i] === remaining[pick] && need[i]! > need[pick]!)) {
          pick = i;
        }
      }
      if (pick === -1) break;
      const units = Math.min(remaining[pick]!, MAX_UNITS_PER_BLOCK, budget);
      remaining[pick]! -= units;
      budget -= units;
      used.add(pick);
      const t = topics[pick]!;
      const kind = kindOf(t);
      items.push({ date, kind, topicId: t.id, title: titleOf(kind, t), minutes: units * UNIT });
    }
  }

  // Fase final: revisão dos temas mais frágeis, em rodízio, sem repetir tema no mesmo dia.
  const focus = topics
    .map((t, i) => ({ t, n: need[i]! }))
    .filter(({ t }) => t.weak || t.status !== 'mastered')
    .sort((a, b) => b.n - a.n)
    .map(({ t }) => t);
  const cycle = focus.length > 0 ? focus : topics;
  let cursor = 0;
  for (const date of reviewDayList) {
    let budget = dailyUnits;
    const usedToday = new Set<string>();
    while (budget >= 2 && usedToday.size < cycle.length) {
      const t = cycle[cursor++ % cycle.length]!;
      if (usedToday.has(t.id)) continue;
      usedToday.add(t.id);
      budget -= 2;
      items.push({ date, kind: 'review', topicId: t.id, title: `Revisar: ${t.name}`, minutes: 2 * UNIT });
    }
  }

  for (const date of mockDays) {
    items.push({
      date,
      kind: 'mock',
      topicId: null,
      title: 'Simulado completo',
      minutes: Math.max(input.dailyMinutes, MOCK_MIN_MINUTES),
    });
  }

  const order: Record<PlanKind, number> = { mock: 0, study: 1, review: 2 };
  items.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
  return { items, skippedTopics, studyDays: free.length, needsQuestions: wantsMocks && !hasQuestions };
}
