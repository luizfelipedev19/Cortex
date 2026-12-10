import type { CreateCard } from '@cortex/shared';

export interface CardCandidate {
  type: 'basic' | 'cloze';
  frontMd: string;
  backMd: string;
  /** De qual regra veio, para a pessoa entender a sugestão. */
  rule: 'definition' | 'bold' | 'list';
}

const MAX_CANDIDATES = 60;
const stripMd = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const norm = (s: string) => stripMd(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// "Termo: definição", "**Termo** — definição", "- Termo - definição". O termo tem até 6 palavras.
const DEFINITION = /^\s*(?:[-*+]\s+|\d+[.)]\s+)?(?:\*\*|__)?([^:—–\n*_]{2,60}?)(?:\*\*|__)?\s*(?::|—|–|\s-\s)\s*(.{12,500})$/;
const BOLD = /\*\*([^*\n]{2,60})\*\*/;
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;

/**
 * Sugere cards a partir do texto da nota, só com regras (sem IA):
 * definições "Termo: texto", frases com termo em **negrito** (viram lacuna) e títulos seguidos de lista (viram "quais são…?").
 */
export function extractCards(md: string): CardCandidate[] {
  const out: CardCandidate[] = [];
  const seen = new Set<string>();
  const push = (c: CardCandidate) => {
    const key = norm(c.frontMd);
    if (!key || seen.has(key) || out.length >= MAX_CANDIDATES) return;
    seen.add(key);
    out.push(c);
  };

  const lines = md.split(/\r?\n/);
  let fence = false;
  let heading = '';
  let items: string[] = [];
  const flushList = () => {
    if (heading && items.length >= 3 && items.length <= 12) {
      push({ type: 'basic', rule: 'list', frontMd: `Quais são os pontos de “${stripMd(heading)}”?`, backMd: items.map((i) => `- ${stripMd(i)}`).join('\n') });
    }
    items = [];
  };

  for (const raw of lines) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = HEADING.exec(raw);
    if (h) {
      flushList();
      heading = h[1]!;
      continue;
    }
    const b = BULLET.exec(raw);
    if (b) items.push(b[1]!);
    else if (raw.trim() !== '') flushList();

    const d = DEFINITION.exec(raw);
    if (d && stripMd(d[1]!).split(' ').length <= 6 && !/^(nota|obs|observação|exemplo|ex|dica|atenção)$/i.test(stripMd(d[1]!))) {
      push({ type: 'basic', rule: 'definition', frontMd: `O que é: ${stripMd(d[1]!)}?`, backMd: d[2]!.trim() });
      continue;
    }
    const bold = BOLD.exec(raw);
    const sentence = stripMd(raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ''));
    if (bold && sentence.length >= 25 && sentence.length <= 300) {
      const term = bold[1]!.trim();
      const cloze = raw
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
        .replace(BOLD, `{{c1::${term}}}`)
        .replace(/\*\*|__/g, '')
        .trim();
      push({ type: 'cloze', rule: 'bold', frontMd: cloze, backMd: '' });
    }
  }
  flushList();
  return out;
}

export const toCreateCard = (c: CardCandidate, noteId: string, topicId?: string): CreateCard => ({
  type: c.type,
  frontMd: c.frontMd,
  backMd: c.backMd,
  noteId,
  ...(topicId ? { topicId } : {}),
  tags: ['da-nota'],
});
