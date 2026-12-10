export interface OverdueItem {
  id: string;
  minutes: number;
}

export interface RescheduleInput {
  /** Tarefas atrasadas, na ordem em que devem ser feitas. */
  overdue: OverdueItem[];
  /** Minutos já agendados por dia (AAAA-MM-DD) a partir de hoje. */
  load: ReadonlyMap<string, number>;
  /** Primeiro dia possível (hoje). */
  today: string;
  dailyMinutes: number;
  /** 0 = domingo … 6 = sábado. */
  weekdays: number[];
  skipDates?: ReadonlySet<string>;
  /** Não agenda depois deste dia (inclusive), como a data da prova. */
  endBy?: string | null;
}

export interface RescheduleResult {
  moves: { id: string; date: string }[];
  /** O que não coube antes do limite. */
  unplaced: string[];
}

const DAY_MS = 86_400_000;
const MAX_DAYS = 400;
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Redistribui as tarefas atrasadas nos próximos dias de estudo: cada uma vai para o primeiro dia (a partir de hoje, sem
 * voltar atrás na ordem) em que ainda cabe no limite diário. Um dia vazio aceita uma tarefa maior que o limite, para
 * ela não ficar sem lugar. Não altera `load`.
 */
export function rescheduleOverdue(input: RescheduleInput): RescheduleResult {
  const { overdue, today, dailyMinutes, endBy } = input;
  const allowed = new Set(input.weekdays);
  const load = new Map(input.load);
  const moves: RescheduleResult['moves'] = [];
  const unplaced: string[] = [];
  if (allowed.size === 0 || dailyMinutes <= 0) return { moves, unplaced: overdue.map((o) => o.id) };

  const limit = endBy ? parse(endBy) : Number.POSITIVE_INFINITY;
  const start = parse(today);
  let floor = start;
  let full = false;

  for (const item of overdue) {
    if (full) {
      unplaced.push(item.id);
      continue;
    }
    let placed = false;
    for (let i = 0; i < MAX_DAYS; i++) {
      const t = floor + i * DAY_MS;
      if (t > limit) break;
      const day = iso(t);
      if (!allowed.has(new Date(t).getUTCDay()) || input.skipDates?.has(day)) continue;
      const used = load.get(day) ?? 0;
      if (used > 0 && used + item.minutes > dailyMinutes) continue;
      load.set(day, used + item.minutes);
      moves.push({ id: item.id, date: day });
      floor = t;
      placed = true;
      break;
    }
    if (!placed) {
      unplaced.push(item.id);
      full = true;
    }
  }
  return { moves, unplaced };
}
