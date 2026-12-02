import type { CreateAttempt, QuestionType } from '@cortex/shared';

export const MAX_RESPONSE_MS = 3_600_000;

/**
 * Marca/desmarca uma opção. single e true_false são radio (substitui); multiple é checkbox
 * com teto em `selectCount`: acima dele a marcação nova é ignorada (desmarcar sempre vale).
 */
export function toggleSelection(
  selected: readonly string[],
  id: string,
  type: QuestionType,
  selectCount: number | null,
): string[] {
  if (type !== 'multiple') return [id];
  if (selected.includes(id)) return selected.filter((s) => s !== id);
  if (selectCount !== null && selected.length >= selectCount) return [...selected];
  return [...selected, id];
}

/** "Responder" só vale com a quantidade certa: 1 em radio; exatamente `selectCount` em multiple. */
export function canSubmitChoice(
  type: QuestionType,
  selected: readonly string[],
  selectCount: number | null,
): boolean {
  if (type === 'multiple') return selectCount !== null && selected.length === selectCount;
  return selected.length === 1;
}

/** Tecla "1".."9" → índice (0-based) na ordem exibida, ou null se não existe tal opção. */
export function keyToOptionIndex(key: string, optionCount: number): number | null {
  if (!/^[1-9]$/.test(key)) return null;
  const idx = Number(key) - 1;
  return idx < optionCount ? idx : null;
}

export function clampResponseMs(startedAt: number, now: number): number {
  return Math.min(MAX_RESPONSE_MS, Math.max(0, Math.round(now - startedAt)));
}

export interface AttemptInput {
  attemptId: string;
  version: number;
  type: QuestionType;
  selectedOptionIds?: readonly string[];
  textAnswer?: string;
  selfAssessment?: boolean;
  startedAt: number;
  now: number;
}

export function buildAttemptBody(i: AttemptInput): CreateAttempt {
  const body: CreateAttempt = {
    attemptId: i.attemptId,
    version: i.version,
    responseMs: clampResponseMs(i.startedAt, i.now),
  };
  if (i.type === 'essay') {
    const text = i.textAnswer?.trim();
    if (text) body.textAnswer = i.textAnswer;
    body.selfAssessment = i.selfAssessment;
  } else {
    body.selectedOptionIds = [...(i.selectedOptionIds ?? [])];
  }
  return body;
}

/** Foco em campo de texto (os radios/checkboxes das opções não contam: os atalhos seguem valendo). */
export function isTextTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName !== 'INPUT') return false;
  const t = (el as HTMLInputElement).type;
  return t !== 'radio' && t !== 'checkbox';
}

export function formatMs(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** Estado de idempotência do envio: o id da tentativa e a escolha ainda sem resposta definitiva. */
export interface AttemptSlot {
  attemptId: string;
  pendingKey: string | null;
}

/**
 * Antes de enviar: a mesma escolha de um envio pendente (retry de rede) reaproveita o id; outra
 * escolha ganha id novo, senão o servidor devolveria 200 idempotente com a correção da anterior.
 */
export function prepareSend(slot: AttemptSlot, key: string, freshId: string): AttemptSlot {
  if (slot.pendingKey !== null && slot.pendingKey !== key) return { attemptId: freshId, pendingKey: key };
  return { attemptId: slot.attemptId, pendingKey: key };
}

/** Só 4xx é definitivo (nada foi gravado): zera o pendente e troca o id. Rede/5xx podem ter gravado. */
export function afterFailure(slot: AttemptSlot, status: number, freshId: string): AttemptSlot {
  if (status >= 400 && status < 500) return { attemptId: freshId, pendingKey: null };
  return slot;
}
