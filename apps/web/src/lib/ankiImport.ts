import type { CreateCard } from '@cortex/shared';

export interface AnkiParse {
  cards: CreateCard[];
  /** Linhas que não viraram card (vazias, sem verso, tamanho inválido). */
  skipped: number;
  separator: 'tab' | ';' | ',';
}

const MAX_SIDE = 20_000;
const SEPARATORS = { tab: '\t', ';': ';', ',': ',' } as const;

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

/** HTML simples do Anki → Markdown. O que não tem equivalente vira texto puro. */
export function ankiHtmlToMd(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<(b|strong)>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(i|em)>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<img[^>]*>/gi, '') // imagens de mídia do Anki ficam de fora
    .replace(/\[sound:[^\]]*\]/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e] ?? m)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Lê linhas de um texto delimitado: aspas duplas protegem separador e quebra de linha; "" vira ". */
function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Tags do Anki são separadas por espaço; "a::b" vira "a|b" (o Cortexo usa "|" para hierarquia). */
function toTags(raw: string, extra: string[]): string[] {
  const own = raw
    .split(/\s+/)
    .map((t) => t.replace(/::/g, '|').trim())
    .filter((t) => t.length > 0 && t.length <= 64);
  return [...new Set([...extra, ...own])].slice(0, 20);
}

/**
 * Importa o "Notas em texto simples" do Anki (.txt) ou um CSV: frente na 1ª coluna, verso na 2ª e tags na última.
 * Linhas "#separator:tab", "#tags column:3" etc. são respeitadas; as demais com "#" são ignoradas.
 */
export function parseAnki(text: string, extraTags: string[] = []): AnkiParse {
  const clean = text.replace(/^﻿/, '');
  const lines = clean.split(/\r?\n/);
  const meta = new Map<string, string>();
  let body = clean;
  let skip = 0;
  for (const l of lines) {
    const m = /^#([a-z ]+):(.*)$/i.exec(l);
    if (!m) break;
    meta.set(m[1]!.trim().toLowerCase(), m[2]!.trim());
    skip += l.length + 1;
  }
  if (skip > 0) body = clean.slice(skip);

  const declared = meta.get('separator');
  const sepName: AnkiParse['separator'] =
    declared === 'tab' || declared === 'Tab' ? 'tab' : declared === 'Semicolon' || declared === ';' ? ';' : declared === 'Comma' || declared === ',' ? ',' : (() => {
      // Olha as primeiras linhas (a primeira pode ser só uma frente sem verso).
      const sample = body
        .split(/\r?\n/)
        .filter((l) => l.trim() !== '')
        .slice(0, 20)
        .join('\n');
      if (sample.includes('\t')) return 'tab';
      return (sample.match(/;/g)?.length ?? 0) > (sample.match(/,/g)?.length ?? 0) ? ';' : ',';
    })();

  const html = meta.get('html') === 'true' || /<(br|div|b|i)\b/i.test(body);
  const tagsCol = Number(meta.get('tags column')) || 0; // 1-based; 0 = detectar
  const rows = parseDelimited(body, SEPARATORS[sepName]).filter((r) => r.some((c) => c.trim() !== '') && !r[0]!.startsWith('#'));

  const cards: CreateCard[] = [];
  let skipped = 0;
  for (const r of rows) {
    const tagIdx = tagsCol > 0 ? tagsCol - 1 : r.length >= 3 ? r.length - 1 : -1;
    const fields = r.filter((_, i) => i !== tagIdx);
    const conv = (s: string | undefined) => (html ? ankiHtmlToMd(s ?? '') : (s ?? '').trim());
    const front = conv(fields[0]);
    const back = conv(fields[1]);
    const tags = toTags(tagIdx >= 0 ? (r[tagIdx] ?? '') : '', extraTags);
    const isCloze = /\{\{c\d+::/.test(front);
    if (!front || front.length > MAX_SIDE || back.length > MAX_SIDE) {
      skipped++;
      continue;
    }
    if (isCloze) {
      // O "extra" do cloze do Anki fica como verso (o Cortexo mostra junto da lacuna).
      cards.push({ type: 'cloze', frontMd: front, backMd: back, tags });
    } else if (back) {
      cards.push({ type: 'basic', frontMd: front, backMd: back, tags });
    } else {
      skipped++;
    }
  }
  return { cards, skipped, separator: sepName };
}
