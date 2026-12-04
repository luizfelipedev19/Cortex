import type {
  ExamCardsResult,
  ExamStatusValue,
  ExamWarning,
  QuestionType,
  Track,
} from '@cortex/shared';

export interface ClockLike {
  elapsedMs: number;
  remainingMs: number | null;
}

/**
 * Tempo restante exibido. Usa o instante LOCAL do recebimento (não `serverNow`): só a diferença
 * `now − receivedAt` importa, então relógio local desajustado não distorce a contagem.
 * Em pausa (`running = false`) o valor fica congelado.
 */
export function displayRemaining(
  clock: ClockLike,
  receivedAt: number,
  now: number,
  running = true,
): number | null {
  if (clock.remainingMs === null) return null;
  const delta = running ? Math.max(0, now - receivedAt) : 0;
  return Math.max(0, clock.remainingMs - delta);
}

export function displayElapsed(
  clock: ClockLike,
  receivedAt: number,
  now: number,
  running = true,
): number {
  return clock.elapsedMs + (running ? Math.max(0, now - receivedAt) : 0);
}

/** mm:ss, ou h:mm:ss a partir de 1 h. Arredonda para cima: 0 só quando o tempo acabou. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export interface NavItem {
  answered: boolean;
  flagged: boolean;
  changed: boolean;
  deleted: boolean;
}

export function navSummary(items: readonly NavItem[]) {
  let answered = 0;
  let flagged = 0;
  let changed = 0;
  for (const i of items) {
    if (i.answered) answered++;
    if (i.flagged) flagged++;
    if (i.changed || i.deleted) changed++;
  }
  return { total: items.length, answered, flagged, empty: items.length - answered, changed };
}

/** Próxima questão sem resposta, excluindo `from` (circular); null se não há outra em branco. */
export function nextUnanswered(items: readonly NavItem[], from: number): number | null {
  const n = items.length;
  for (let step = 1; step < n; step++) {
    const idx = (from + step) % n;
    if (!items[idx]!.answered) return idx;
  }
  return null;
}

export type ExamKeyAction =
  | { kind: 'prev' }
  | { kind: 'next' }
  | { kind: 'select'; index: number }
  | { kind: 'flag' }
  | null;

export interface KeyContext {
  optionCount: number;
  /** Foco em campo de texto. */
  targetIsText: boolean;
  /** Envio de finalização em curso, pausa ou questão ainda carregando. */
  blocked: boolean;
  modifier?: boolean;
}

export function keyToAction(key: string, ctx: KeyContext): ExamKeyAction {
  if (ctx.targetIsText || ctx.blocked || ctx.modifier) return null;
  if (key === 'ArrowLeft') return { kind: 'prev' };
  if (key === 'ArrowRight') return { kind: 'next' };
  if (key === 'm' || key === 'M') return { kind: 'flag' };
  if (/^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    return index < ctx.optionCount ? { kind: 'select', index } : null;
  }
  return null;
}

/** Clique numa opção é aceito? Em multiple, marcar acima de `selectCount` é recusado; desmarcar sempre vale. */
export function canSelect(
  type: QuestionType,
  selected: readonly string[],
  selectCount: number | null,
  optionId: string,
): boolean {
  if (type !== 'multiple') return true;
  if (selected.includes(optionId)) return true;
  return selectCount === null || selected.length < selectCount;
}

/** Minutos digitados → timeLimitS. Vazio = sem limite (null); fora de 1..360 min ou não inteiro = 'invalid'. */
export function toTimeLimitS(minutes: string): number | null | 'invalid' {
  const t = minutes.trim();
  if (t === '') return null;
  if (!/^\d+$/.test(t)) return 'invalid';
  const m = Number(t);
  return m >= 1 && m <= 360 ? m * 60 : 'invalid';
}

export function planWarningText(w: ExamWarning, domainName?: string | null): string {
  switch (w.code) {
    case 'domain_shortfall':
      return `${domainName ? `Domínio "${domainName}"` : 'Um domínio'} tem só ${w.available ?? 0} questões disponíveis (pedidas: ${w.requested ?? 0}). A diferença foi redistribuída entre os outros domínios.`;
    case 'total_shortfall':
      return `Não há questões suficientes: o simulado terá ${w.available ?? 0} de ${w.requested ?? 0} questões.`;
    case 'weights_not_100':
      return 'Os pesos dos domínios não somam 100%. A distribuição foi normalizada proporcionalmente.';
    case 'excluded_without_domain':
      return `${w.count ?? 0} questão(ões) ficaram de fora porque o tema não tem domínio.`;
  }
}

export function finishConfirmText(s: { empty: number; flagged: number }): string {
  let head =
    s.empty > 0
      ? `Faltam ${s.empty} ${s.empty === 1 ? 'questão' : 'questões'} sem resposta`
      : 'Todas as questões foram respondidas';
  if (s.flagged > 0)
    head += ` e ${s.flagged} ${s.flagged === 1 ? 'está marcada' : 'estão marcadas'} para revisar`;
  return `${head}. Finalizar o simulado agora? Depois disso não dá para alterar as respostas.`;
}

export function examStatusLabel(status: ExamStatusValue, finishReason: string | null): string {
  switch (status) {
    case 'in_progress':
      return 'Em andamento';
    case 'paused':
      return 'Pausado';
    case 'finished':
      return finishReason === 'time_up' ? 'Finalizado (tempo esgotado)' : 'Finalizado';
    case 'abandoned':
      return 'Abandonado';
  }
}

const LOW_TIME_MS = 5 * 60_000;

/** Valores exibidos pelo cronômetro; `remainingMs` null = sem limite (mostra o decorrido). */
export function clockView(clock: ClockLike, receivedAt: number, now: number, running: boolean) {
  const remainingMs = displayRemaining(clock, receivedAt, now, running);
  const ms = remainingMs ?? displayElapsed(clock, receivedAt, now, running);
  return {
    limited: remainingMs !== null,
    text: formatClock(ms),
    low: remainingMs !== null && remainingMs <= LOW_TIME_MS,
    expired: running && remainingMs !== null && remainingMs <= 0,
  };
}

export type ExamConfig = Pick<
  Track,
  | 'examDate'
  | 'targetScore'
  | 'scoreMin'
  | 'passScore'
  | 'scoreMax'
  | 'examQuestionCount'
  | 'examTimeLimitS'
>;

/** Só os campos da prova que mudaram (PATCH enxuto). */
export function diffExamConfig(track: ExamConfig, next: ExamConfig): Partial<ExamConfig> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(next) as (keyof ExamConfig)[]) {
    if (next[k] !== track[k]) out[k] = next[k];
  }
  return out as Partial<ExamConfig>;
}

export function skippedCounts(skipped: ExamCardsResult['skipped']) {
  let alreadyCreated = 0;
  let tooLong = 0;
  for (const s of skipped) {
    if (s.reason === 'too_long') tooLong++;
    else alreadyCreated++;
  }
  return { alreadyCreated, tooLong };
}

export function cardsResultText(r: ExamCardsResult): string {
  const { alreadyCreated, tooLong } = skippedCounts(r.skipped);
  const parts = [`${r.created} ${r.created === 1 ? 'card criado' : 'cards criados'}`];
  if (alreadyCreated > 0) parts.push(`${alreadyCreated} já existiam`);
  if (tooLong > 0)
    parts.push(`${tooLong} ${tooLong === 1 ? 'item longo demais não gera' : 'itens longos demais não geram'} card`);
  return `${parts.join(', ')}.`;
}
