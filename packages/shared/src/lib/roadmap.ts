/** Tópico do roadmap com o tempo total estimado para estudá-lo. */
export interface RoadmapTopicLike {
  name: string;
  minutes: number;
}
export interface RoadmapSubjectLike {
  name: string;
  topics: RoadmapTopicLike[];
}
export interface RoadmapStageLike {
  title: string;
  subjects: RoadmapSubjectLike[];
}

export interface ScheduledItem {
  date: string;
  kind: 'study' | 'review' | 'mock';
  title: string;
  minutes: number;
  /** Tópico estudado (índices no roadmap); nulo em revisão e prova. */
  ref: { stage: number; subject: number; topic: number } | null;
}

export interface RoadmapSchedule {
  items: ScheduledItem[];
  /** Último dia com tarefa (null se nada coube). */
  endDate: string | null;
  studyDays: number;
  totalMinutes: number;
  /** Algo ficou de fora por passar do limite (ex.: a data da prova). */
  truncated: boolean;
}

export interface ScheduleInput {
  stages: RoadmapStageLike[];
  /** Primeiro dia possível (AAAA-MM-DD). */
  startDate: string;
  dailyMinutes: number;
  /** 0 = domingo … 6 = sábado. */
  weekdays: number[];
  /** Não agenda depois deste dia (inclusive). */
  endBy?: string | null;
  /** Dias (AAAA-MM-DD) sem estudo, como feriados. */
  skipDates?: ReadonlySet<string>;
}

const MIN_SLICE = 15;
const REVIEW_MINUTES = 30;
const MOCK_MINUTES = 45;
const MAX_DAYS = 800;

const DAY_MS = 86_400_000;
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (ms: number) => new Date(ms).getUTCDay();

interface Chunk {
  taskKey: string;
  stage: number;
  subject: number;
  topic: number;
  name: string;
  minutes: number;
  date: string;
}

/**
 * Distribui os tópicos (na ordem do roadmap) pelos dias de estudo, respeitando o limite diário.
 * Tópico longo vira "parte 1/2, 2/2"; no começo de cada semana entra uma revisão do que foi estudado na anterior;
 * ao fim de cada etapa entra uma prova da etapa.
 */
export function scheduleRoadmap(input: ScheduleInput): RoadmapSchedule {
  const { stages, startDate, dailyMinutes, endBy } = input;
  const allowed = new Set(input.weekdays);
  const empty: RoadmapSchedule = { items: [], endDate: null, studyDays: 0, totalMinutes: 0, truncated: false };
  if (allowed.size === 0 || dailyMinutes < MIN_SLICE) return empty;

  const queue = stages.flatMap((st, si) =>
    st.subjects.flatMap((su, ui) =>
      su.topics.map((t, ti) => ({ key: `${si}.${ui}.${ti}`, stage: si, subject: ui, topic: ti, name: t.name, left: Math.max(MIN_SLICE, Math.round(t.minutes)), last: false })),
    ),
  );
  // Marca o último tópico de cada etapa: depois dele entra a prova da etapa.
  const lastOfStage = new Map<number, string>();
  for (const q of queue) lastOfStage.set(q.stage, q.key);

  const chunks: Chunk[] = [];
  const extras: ScheduledItem[] = [];
  const limit = endBy ? parse(endBy) : Number.POSITIVE_INFINITY;
  let truncated = false;
  let cursor = parse(startDate);
  let prevWeekTopics: string[] = [];
  let weekTopics: string[] = [];
  let lastWeekday = -1;
  let pendingMock: number | null = null;
  const studyDays = new Set<string>();

  for (let guard = 0; guard < MAX_DAYS && (queue.length > 0 || pendingMock !== null); guard++, cursor += DAY_MS) {
    if (cursor > limit) {
      truncated = queue.length > 0 || pendingMock !== null;
      break;
    }
    const wd = weekdayOf(cursor);
    const day = iso(cursor);
    if (!allowed.has(wd) || input.skipDates?.has(day)) continue;
    let room = dailyMinutes;

    // Virou a semana: revisa o que foi estudado na anterior.
    if (lastWeekday !== -1 && wd <= lastWeekday) {
      prevWeekTopics = weekTopics;
      weekTopics = [];
      if (prevWeekTopics.length > 0 && room >= REVIEW_MINUTES + MIN_SLICE) {
        const shown = prevWeekTopics.slice(0, 3).join(', ') + (prevWeekTopics.length > 3 ? '…' : '');
        extras.push({ date: day, kind: 'review', title: `Revisão da semana: ${shown}`, minutes: REVIEW_MINUTES, ref: null });
        room -= REVIEW_MINUTES;
        studyDays.add(day);
      }
    }
    lastWeekday = wd;

    if (pendingMock !== null) {
      extras.push({ date: day, kind: 'mock', title: `Prova da etapa: ${stages[pendingMock]!.title}`, minutes: MOCK_MINUTES, ref: null });
      room = Math.max(0, room - MOCK_MINUTES);
      studyDays.add(day);
      pendingMock = null;
    }

    while (queue.length > 0 && room >= MIN_SLICE) {
      const t = queue[0]!;
      const take = Math.min(t.left, room);
      // Sobra pequena demais: deixa o restante do tópico para o próximo dia em vez de criar uma fatia mínima.
      if (take < t.left && take < MIN_SLICE) break;
      // Dia já usado e a sobra é curta: o tópico começa inteiro no próximo dia, em vez de ganhar uma fatia solta.
      if (take < t.left && room < dailyMinutes && take < 2 * MIN_SLICE) break;
      chunks.push({ taskKey: t.key, stage: t.stage, subject: t.subject, topic: t.topic, name: t.name, minutes: take, date: day });
      weekTopics.push(t.name);
      studyDays.add(day);
      t.left -= take;
      room -= take;
      if (t.left <= 0) {
        queue.shift();
        if (lastOfStage.get(t.stage) === t.key) {
          pendingMock = t.stage;
          break;
        }
      }
    }
  }

  // Numera as partes dos tópicos que ocuparam mais de um dia.
  const parts = new Map<string, number>();
  for (const c of chunks) parts.set(c.taskKey, (parts.get(c.taskKey) ?? 0) + 1);
  const seen = new Map<string, number>();
  const study: ScheduledItem[] = chunks.map((c) => {
    const total = parts.get(c.taskKey)!;
    const n = (seen.get(c.taskKey) ?? 0) + 1;
    seen.set(c.taskKey, n);
    return {
      date: c.date,
      kind: 'study' as const,
      title: total > 1 ? `${c.name} (parte ${n}/${total})` : c.name,
      minutes: c.minutes,
      ref: { stage: c.stage, subject: c.subject, topic: c.topic },
    };
  });

  const kindOrder = { review: 0, mock: 1, study: 2 } as const;
  const items = [...study, ...extras].sort((a, b) => a.date.localeCompare(b.date) || kindOrder[a.kind] - kindOrder[b.kind]);
  return {
    items,
    endDate: items.length ? items[items.length - 1]!.date : null,
    studyDays: studyDays.size,
    totalMinutes: items.reduce((n, i) => n + i.minutes, 0),
    truncated,
  };
}
