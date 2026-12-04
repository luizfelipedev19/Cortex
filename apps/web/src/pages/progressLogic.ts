import type {
  CreateStudySession,
  ExamEvolutionPoint,
  ProgressDomain,
  ProgressTopic,
  TopicStatus,
} from '@cortex/shared';

// Espelham STUDY_SESSION_{MIN,MAX}_S do shared; importar o valor puxaria o schema Zod para o bundle inicial.
const STUDY_SESSION_MIN_S = 60;
const STUDY_SESSION_MAX_S = 43_200;

const STATUS_LABEL: Record<TopicStatus, string> = {
  not_started: 'Não iniciado',
  studying: 'Estudando',
  reviewing: 'Revisando',
  mastered: 'Dominado',
};
const STATUS_ICON: Record<TopicStatus, string> = {
  not_started: '○',
  studying: '◔',
  reviewing: '◑',
  mastered: '●',
};

export const TOPIC_STATUSES: TopicStatus[] = ['not_started', 'studying', 'reviewing', 'mastered'];
export const statusLabel = (s: TopicStatus): string => STATUS_LABEL[s];
export const statusIcon = (s: TopicStatus): string => STATUS_ICON[s];

/** "45 min", "1 h 05 min"; abaixo de 1 min mostra "< 1 min" (0 vira "0 min"). */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 min';
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 1) return '< 1 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')} min`;
}

/** Relógio do cronômetro: mm:ss, ou h:mm:ss a partir de 1 h. */
export function formatStopwatch(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function daysToExamText(days: number | null): string {
  if (days === null) return 'Defina a data da prova';
  if (days === 0) return 'A prova é hoje';
  if (days === 1) return 'Prova em 1 dia';
  if (days > 1) return `Prova em ${days} dias`;
  const ago = -days;
  return ago === 1 ? 'A prova foi ontem' : `A prova foi há ${ago} dias`;
}

/** Percentual 0–100 da meta diária; `null` quando a meta está desligada (targetMin ≤ 0). */
export function goalProgress(doneMs: number, targetMin: number): number | null {
  if (!(targetMin > 0)) return null;
  const pct = (Math.max(0, doneMs) / (targetMin * 60_000)) * 100;
  return Math.min(100, Math.max(0, Math.round(pct)));
}

/** Razão part/whole em %, arredondada; `null` sem denominador. */
export function ratioPct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export const pctText = (v: number | null): string => (v === null ? '—' : `${v}%`);

// ---- Gráfico de evolução ----

export const CHART_MARGIN = { top: 10, right: 12, bottom: 22, left: 40 } as const;

export interface ChartPoint {
  x: number;
  y: number;
  /** Percentual 0–100 exibido (pct do contrato × 100, limitado a 0–100). */
  pct: number;
  item: ExamEvolutionPoint;
}

export interface Chart {
  points: ChartPoint[];
  /** Y da linha de aprovação (a do último ponto, em %); null sem pontos. */
  passY: number | null;
  passPct: number | null;
  /** Polilinha "x,y x,y". */
  line: string;
  plot: { left: number; right: number; top: number; bottom: number };
  /** Y das marcas do eixo em 0, 25, 50, 75 e 100%. */
  ticks: { pct: number; y: number }[];
}

const clampPct = (v: number) => Math.min(100, Math.max(0, v));

/** Aprovação de um ponto em % da escala dele (escalas diferentes entre simulados são normalizadas). */
export function passPctOf(p: ExamEvolutionPoint): number {
  const span = p.scaleMax - p.scaleMin;
  return span > 0 ? clampPct(((p.passScore - p.scaleMin) / span) * 100) : 0;
}

export function chartPoints(items: ExamEvolutionPoint[], width: number, height: number): Chart {
  const m = CHART_MARGIN;
  const plot = {
    left: m.left,
    right: Math.max(m.left, width - m.right),
    top: m.top,
    bottom: Math.max(m.top, height - m.bottom),
  };
  const yOf = (pct: number) => plot.bottom - (pct / 100) * (plot.bottom - plot.top);
  const n = items.length;
  const points = items.map((item, i): ChartPoint => {
    const pct = clampPct(item.pct * 100);
    // Um ponto só fica no centro; vários, espaçados por ordem (não por data).
    const x = n === 1 ? (plot.left + plot.right) / 2 : plot.left + (i / (n - 1)) * (plot.right - plot.left);
    return { x, y: yOf(pct), pct, item };
  });
  const last = items[n - 1];
  const passPct = last ? passPctOf(last) : null;
  return {
    points,
    passPct,
    passY: passPct === null ? null : yOf(passPct),
    line: points.map((p) => `${p.x},${p.y}`).join(' '),
    plot,
    ticks: [0, 25, 50, 75, 100].map((pct) => ({ pct, y: yOf(pct) })),
  };
}

// ---- Árvore de temas por domínio ----

export interface TopicRow {
  topic: ProgressTopic;
  depth: number;
}
export interface DomainGroup {
  domainId: string | null;
  name: string;
  rows: TopicRow[];
}

/**
 * Agrupa por domínio efetivo (na ordem de `domains`; "Sem domínio" por último) e ordena em
 * pré-ordem por parentId. Um tema cujo pai está em outro domínio vira raiz do seu grupo.
 */
export function groupTopicsByDomain(
  topics: ProgressTopic[],
  domains: Pick<ProgressDomain, 'domainId' | 'name'>[],
): DomainGroup[] {
  const known = new Set(domains.map((d) => d.domainId));
  const keyOf = (t: ProgressTopic) => (t.domainId !== null && known.has(t.domainId) ? t.domainId : null);
  const byId = new Map(topics.map((t) => [t.topicId, t]));

  const groups: DomainGroup[] = [
    ...domains.filter((d) => d.domainId !== null),
    { domainId: null, name: 'Sem domínio' },
  ].map((d) => ({ domainId: d.domainId, name: d.name, rows: [] }));
  const groupOf = new Map(groups.map((g) => [g.domainId, g]));

  const children = new Map<string, ProgressTopic[]>();
  const roots = new Map<string | null, ProgressTopic[]>();
  for (const t of topics) {
    const parent = t.parentId ? byId.get(t.parentId) : undefined;
    if (parent && keyOf(parent) === keyOf(t)) {
      const list = children.get(parent.topicId) ?? [];
      list.push(t);
      children.set(parent.topicId, list);
    } else {
      const k = keyOf(t);
      const list = roots.get(k) ?? [];
      list.push(t);
      roots.set(k, list);
    }
  }

  const walk = (t: ProgressTopic, depth: number, out: TopicRow[]) => {
    out.push({ topic: t, depth });
    for (const c of children.get(t.topicId) ?? []) walk(c, depth + 1, out);
  };
  for (const [k, list] of roots) {
    const g = groupOf.get(k);
    if (g) for (const t of list) walk(t, 0, g.rows);
  }
  return groups.filter((g) => g.rows.length > 0);
}

// ---- Sessões de estudo ----

export type SessionInputError =
  | 'no_track'
  | 'invalid_start'
  | 'invalid_duration'
  | 'too_short'
  | 'too_long'
  | 'future';

const SESSION_ERROR_TEXT: Record<SessionInputError, string> = {
  no_track: 'Escolha a trilha.',
  invalid_start: 'Informe uma data e hora de início válidas.',
  invalid_duration: 'Informe a duração.',
  too_short: 'A duração mínima para registrar é de 1 minuto.',
  too_long: 'A duração máxima é de 12 horas (720 minutos).',
  future: 'A sessão não pode terminar no futuro.',
};
export const sessionErrorText = (e: SessionInputError): string => SESSION_ERROR_TEXT[e];

export interface SessionInput {
  id: string;
  trackId: string;
  topicId: string | null;
  startedAt: Date | null;
  durationS: number;
  note: string;
}

export type SessionResult =
  | { ok: true; body: CreateStudySession }
  | { ok: false; error: SessionInputError };

/** Mesma tolerância do servidor: início + duração não pode passar de agora + 60 s. */
export function sessionInputToBody(input: SessionInput, now: Date): SessionResult {
  if (!input.trackId) return { ok: false, error: 'no_track' };
  const start = input.startedAt;
  if (!start || Number.isNaN(start.getTime())) return { ok: false, error: 'invalid_start' };
  if (!Number.isFinite(input.durationS)) return { ok: false, error: 'invalid_duration' };
  const durationS = Math.round(input.durationS);
  if (durationS < STUDY_SESSION_MIN_S) return { ok: false, error: 'too_short' };
  if (durationS > STUDY_SESSION_MAX_S) return { ok: false, error: 'too_long' };
  if (start.getTime() + durationS * 1000 > now.getTime() + 60_000) return { ok: false, error: 'future' };
  const note = input.note.trim();
  return {
    ok: true,
    body: {
      id: input.id,
      trackId: input.trackId,
      ...(input.topicId ? { topicId: input.topicId } : {}),
      startedAt: start.toISOString(),
      durationS,
      ...(note ? { note } : {}),
    },
  };
}

/** Valor de <input type="datetime-local"> ("YYYY-MM-DDTHH:mm", hora local) → Date, ou null. */
export function parseLocalDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date → valor de <input type="datetime-local"> na hora local. */
export function toLocalDateTimeValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
