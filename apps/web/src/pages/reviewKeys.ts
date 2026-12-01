import type { AnswerBody } from '@cortex/shared';

type Rating = AnswerBody['rating'];

export type KeyAction = { kind: 'flip' } | { kind: 'rate'; rating: Rating } | null;

// Teclas 1–4 (Errei/Difícil/Bom/Fácil) mapeiam para as notas 1/3/4/5 do SM-2.
const RATING_BY_KEY: Record<string, Rating> = { '1': 1, '2': 3, '3': 4, '4': 5 };

export function keyToAction(key: string, flipped: boolean, targetIsField: boolean): KeyAction {
  if (targetIsField) return null;
  if (key === ' ') return flipped ? null : { kind: 'flip' };
  const rating = RATING_BY_KEY[key];
  return flipped && rating ? { kind: 'rate', rating } : null;
}

export function isFieldTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}
