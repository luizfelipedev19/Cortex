import { clozeNumbers } from '@cortex/shared';
import type { CardType } from '@cortex/shared';

export const MAX_CLOZE_DELETIONS = 100;

/** Espelha os refinements do createCardSchema: o POST os devolveria como 400 genérico. */
export function validateNewCard(type: CardType, frontMd: string, backMd: string): string | null {
  if (type === 'cloze') {
    const count = new Set(clozeNumbers(frontMd)).size;
    if (count === 0) return 'cloze_without_deletions';
    if (count > MAX_CLOZE_DELETIONS) return 'too_many_cloze_deletions';
    return null;
  }
  if (frontMd.trim() === '') return 'empty_side';
  if (type === 'reversible' && backMd.trim() === '') return 'empty_side';
  return null;
}
