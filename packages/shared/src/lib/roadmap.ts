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
  /** Tema a que a etapa pertence (ex.: "PHP", "Inglês"); usado no bloco diário e no limite de temas por semana. */
  theme?: string | undefined;
  subjects: RoadmapSubjectLike[];
}

/** Como o cronograma é montado além da ordem das etapas. Tudo opcional. */
export interface SchedulePrefs {
  /** Um tema estudado todo dia em paralelo (ex.: inglês, 20 min), fora do limite de temas por semana. */
  lane?: { theme: string; minutesPerDay: number } | null | undefined;
  /** No máximo quantos temas diferentes entram na mesma semana (fora o bloco diário). */
  maxThemesPerWeek?: number | null | undefined;
  /** A cada N semanas, a semana inteira é de revisão e simulado, sem conteúdo novo. */
  reviewEveryWeeks?: number | null | undefined;
  /** Uma tarefa de entregável prático no último dia de estudo de cada semana. */
  weeklyDeliverable?: boolean | undefined;
}

export interface ScheduledItem {
  date: string;
  kind: 'study' | 'review' | 'mock';
  title: string;
  minutes: number;
  /** Tópico estudado (índices no roadmap); nulo em revisão, prova e entregável. */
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
  prefs?: SchedulePrefs | undefined;
}

export const MIN_SLICE = 15;
export const REVIEW_MINUTES = 30;
export const MOCK_MINUTES = 45;
export const DELIVERABLE_MINUTES = 45;
const MAX_DAYS = 800;

/** Semana de revisão: uma sequência de tarefas, uma por dia de estudo. */
const REVIEW_WEEK_PLAN: { kind: ScheduledItem['kind']; title: string; minutes: number }[] = [
  { kind: 'review', title: 'Revisão espaçada: flashcards do que você estudou nas últimas semanas', minutes: 40 },
  { kind: 'mock', title: 'Simulado de revisão (cronometrado, sem consulta)', minutes: 60 },
  { kind: 'review', title: 'Corrigir o simulado: refazer as questões que errou e anotar no caderno de erros', minutes: 45 },
  { kind: 'study', title: 'Resumo escrito: o que aprendi nestas semanas e o que ainda está fraco', minutes: 30 },
];

const DAY_MS = 86_400_000;
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (ms: number) => new Date(ms).getUTCDay();
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Se a etapa é do tema do bloco diário (comparação sem acento e sem diferenciar maiúsculas). */
export function isLaneTheme(stageTheme: string | undefined, laneTheme: string | undefined): boolean {
  if (!stageTheme || !laneTheme) return false;
  const a = norm(stageTheme);
  const b = norm(laneTheme);
  return a !== '' && b !== '' && (a.includes(b) || b.includes(a));
}

interface Task {
  key: string;
  stage: number;
  subject: number;
  topic: number;
  name: string;
  left: number;
  theme: string;
}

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
 * Distribui os tópicos pelos dias de estudo, respeitando o limite diário.
 * Tópico longo vira "parte 1/2, 2/2"; no começo de cada semana entra uma revisão da anterior; ao fim de cada etapa entra
 * uma prova da etapa. Com `prefs`: um tema em bloco diário paralelo, limite de temas por semana, semanas de revisão
 * periódicas e entregável semanal.
 */
export function scheduleRoadmap(input: ScheduleInput): RoadmapSchedule {
  const { stages, startDate, dailyMinutes, endBy } = input;
  const prefs = input.prefs ?? {};
  const allowed = new Set(input.weekdays);
  const empty: RoadmapSchedule = { items: [], endDate: null, studyDays: 0, totalMinutes: 0, truncated: false };
  if (allowed.size === 0 || dailyMinutes < MIN_SLICE) return empty;

  const laneStages = prefs.lane ? stages.map((s) => isLaneTheme(s.theme, prefs.lane!.theme)) : stages.map(() => false);
  const hasLane = laneStages.some(Boolean);
  const laneMin = hasLane ? Math.min(Math.max(MIN_SLICE, Math.round(prefs.lane!.minutesPerDay)), Math.max(MIN_SLICE, dailyMinutes - MIN_SLICE)) : 0;

  const build = (lane: boolean): Task[] =>
    stages.flatMap((st, si) =>
      laneStages[si] !== lane
        ? []
        : st.subjects.flatMap((su, ui) =>
            su.topics.map((t, ti) => ({ key: `${si}.${ui}.${ti}`, stage: si, subject: ui, topic: ti, name: t.name, left: Math.max(MIN_SLICE, Math.round(t.minutes)), theme: st.theme ?? '' })),
          ),
    );
  const mainQ = build(false);
  const laneQ = build(true);
  // Marca o último tópico de cada etapa do fluxo principal: depois dele entra a prova da etapa.
  const lastOfStage = new Map<number, string>();
  const reviewEveryPref = prefs.reviewEveryWeeks && prefs.reviewEveryWeeks >= 2 ? Math.floor(prefs.reviewEveryWeeks) : null;
  // Com semanas de revisão, o simulado delas substitui a prova de cada etapa (que custaria 45 min por etapa).
  if (reviewEveryPref === null) for (const q of mainQ) lastOfStage.set(q.stage, q.key);

  const maxThemes = prefs.maxThemesPerWeek && prefs.maxThemesPerWeek > 0 ? Math.floor(prefs.maxThemesPerWeek) : null;
  const reviewEvery = prefs.reviewEveryWeeks && prefs.reviewEveryWeeks >= 2 ? Math.floor(prefs.reviewEveryWeeks) : null;

  const chunks: Chunk[] = [];
  const extras: ScheduledItem[] = [];
  const limit = endBy ? parse(endBy) : Number.POSITIVE_INFINITY;
  let truncated = false;
  let cursor = parse(startDate);
  let prevWeekTopics: string[] = [];
  let weekTopics: string[] = [];
  const weekThemes = new Set<string>();
  let weekIndex = 0;
  let reviewDay = 0;
  let lastWeekday = -1;
  let pendingMock: number | null = null;
  const studyDays = new Set<string>();

  /** Ainda há dia de estudo depois deste, na mesma semana? (para achar o último dia da semana) */
  const isLastStudyDayOfWeek = (ms: number): boolean => {
    const wd = weekdayOf(ms);
    for (let k = 1; wd + k <= 6; k++) {
      if (allowed.has(wd + k) && !input.skipDates?.has(iso(ms + k * DAY_MS))) return false;
    }
    return true;
  };

  /** Consome tópicos da fila no tempo disponível; devolve o que sobrou. */
  const consume = (queue: Task[], roomIn: number, roomStart: number, day: string, main: boolean): number => {
    let room = roomIn;
    while (queue.length > 0 && room >= MIN_SLICE) {
      const t = queue[0]!;
      if (main && maxThemes !== null && !weekThemes.has(t.theme) && weekThemes.size >= maxThemes) break;
      const take = Math.min(t.left, room);
      // Sobra pequena demais: deixa o restante do tópico para o próximo dia em vez de criar uma fatia mínima.
      if (take < t.left && take < MIN_SLICE) break;
      // Dia já usado e a sobra é curta: o tópico começa inteiro no próximo dia, em vez de ganhar uma fatia solta.
      if (take < t.left && room < roomStart && take < 2 * MIN_SLICE) break;
      chunks.push({ taskKey: t.key, stage: t.stage, subject: t.subject, topic: t.topic, name: t.name, minutes: take, date: day });
      weekTopics.push(t.name);
      if (main) weekThemes.add(t.theme);
      studyDays.add(day);
      t.left -= take;
      room -= take;
      if (t.left <= 0) {
        queue.shift();
        if (main && lastOfStage.get(t.stage) === t.key) {
          pendingMock = t.stage;
          break;
        }
      }
    }
    return room;
  };

  for (let guard = 0; guard < MAX_DAYS && (mainQ.length > 0 || laneQ.length > 0 || pendingMock !== null); guard++, cursor += DAY_MS) {
    if (cursor > limit) {
      truncated = mainQ.length > 0 || laneQ.length > 0 || pendingMock !== null;
      break;
    }
    const wd = weekdayOf(cursor);
    const day = iso(cursor);
    if (!allowed.has(wd) || input.skipDates?.has(day)) continue;
    let room = dailyMinutes;

    // Virou a semana: revisa o que foi estudado na anterior e zera o limite de temas.
    if (lastWeekday !== -1 && wd <= lastWeekday) {
      prevWeekTopics = weekTopics;
      weekTopics = [];
      weekThemes.clear();
      weekIndex++;
      reviewDay = 0;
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

    // Bloco diário em paralelo (ex.: inglês): vem primeiro e não conta no limite de temas por semana.
    if (laneQ.length > 0 && laneMin > 0) {
      const laneRoom = Math.min(laneMin, room);
      room -= laneRoom - consume(laneQ, laneRoom, laneRoom, day, false);
    }

    const reviewWeek = reviewEvery !== null && mainQ.length > 0 && (weekIndex + 1) % reviewEvery === 0;
    if (reviewWeek) {
      // Semana de revisão: nada de conteúdo novo; uma tarefa de revisão ou simulado por dia de estudo.
      const step = REVIEW_WEEK_PLAN[reviewDay];
      if (step && room >= MIN_SLICE) {
        extras.push({ date: day, kind: step.kind, title: step.title, minutes: Math.min(room, step.minutes), ref: null });
        studyDays.add(day);
      }
      reviewDay++;
      continue;
    }

    // Último dia de estudo da semana: reserva tempo para o entregável prático.
    const deliverable = Boolean(prefs.weeklyDeliverable) && mainQ.length > 0 && isLastStudyDayOfWeek(cursor) && room >= DELIVERABLE_MINUTES + MIN_SLICE;
    consume(mainQ, room - (deliverable ? DELIVERABLE_MINUTES : 0), dailyMinutes, day, true);
    if (deliverable && weekThemes.size > 0) {
      const themes = [...weekThemes].filter(Boolean).slice(0, 2).join(' e ');
      extras.push({
        date: day,
        kind: 'study',
        title: `Entregável da semana${themes ? ` (${themes})` : ''}: aplique o que estudou num mini projeto, numa refatoração do seu trabalho ou num post de aprendizado`,
        minutes: DELIVERABLE_MINUTES,
        ref: null,
      });
      studyDays.add(day);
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
