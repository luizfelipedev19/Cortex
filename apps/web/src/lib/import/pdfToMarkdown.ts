/** Fragmento de texto de uma página PDF (coordenadas em pontos; y cresce para cima). */
export interface PdfItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Line {
  text: string;
  x: number;
  y: number;
  size: number;
  page: number;
}

const BULLET = /^[•●▪◦·–—*-]\s+/;
const NUMBERED = /^\d{1,3}[.)]\s+/;

function buildLines(items: PdfItem[], page: number): Line[] {
  const sorted = items
    .filter((i) => i.str.trim() !== '')
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PdfItem[][] = [];
  for (const it of sorted) {
    const row = rows[rows.length - 1];
    const ref = row?.[0];
    if (row && ref && Math.abs(it.y - ref.y) <= Math.max(2, 0.4 * Math.max(ref.h, it.h))) {
      row.push(it);
    } else {
      rows.push([it]);
    }
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = '';
    let prev: PdfItem | undefined;
    for (const it of row) {
      if (prev && it.x - (prev.x + prev.w) > 0.15 * it.h && !text.endsWith(' ') && !it.str.startsWith(' ')) {
        text += ' ';
      }
      text += it.str;
      prev = it;
    }
    const biggest = row.reduce((m, i) => (i.str.length > m.str.length ? i : m), row[0]!);
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      x: row[0]!.x,
      y: row[0]!.y,
      size: Math.round(biggest.h * 2) / 2,
      page,
    };
  });
}

/** Tamanho de fonte dominante (por quantidade de caracteres) = texto corrido. */
function bodySize(lines: Line[]): number {
  const bySize = new Map<number, number>();
  for (const l of lines) bySize.set(l.size, (bySize.get(l.size) ?? 0) + l.text.length);
  let best = 0;
  let bestChars = -1;
  for (const [size, chars] of bySize) {
    if (chars > bestChars) {
      best = size;
      bestChars = chars;
    }
  }
  return best;
}

/** Cabeçalhos/rodapés: linhas curtas (com dígitos normalizados) repetidas em metade das páginas. */
function repeatedKeys(lines: Line[], pageCount: number): Set<string> {
  if (pageCount < 3) return new Set();
  const pagesByKey = new Map<string, Set<number>>();
  for (const l of lines) {
    if (l.text.length > 80) continue;
    const key = l.text.replace(/\d+/g, '#').toLowerCase();
    let pages = pagesByKey.get(key);
    if (!pages) pagesByKey.set(key, (pages = new Set()));
    pages.add(l.page);
  }
  const threshold = Math.max(3, Math.ceil(pageCount / 2));
  return new Set([...pagesByKey].filter(([, p]) => p.size >= threshold).map(([k]) => k));
}

/**
 * Converte o texto posicionado de um PDF em Markdown. É uma heurística: PDF não guarda estrutura,
 * então títulos saem do tamanho da fonte, listas dos marcadores e parágrafos do espaçamento.
 * Tabelas e colunas não são reconstruídas.
 */
export function pdfToMarkdown(pages: PdfItem[][]): string {
  const lines = pages.flatMap((items, i) => buildLines(items, i));
  if (lines.length === 0) return '';

  const body = bodySize(lines);
  const drop = repeatedKeys(lines, pages.length);
  const kept = lines.filter((l) => !drop.has(l.text.replace(/\d+/g, '#').toLowerCase()) || l.text.length > 80);

  const headingSizes = [
    ...new Set(kept.filter((l) => l.size >= body * 1.12 && l.text.length <= 120).map((l) => l.size)),
  ].sort((a, b) => b - a);
  const levelOf = (size: number) => Math.min(headingSizes.indexOf(size) + 1, 3);

  const blocks: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push(para.join(' '));
    para = [];
  };
  const flushList = () => {
    if (list.length) blocks.push(list.join('\n'));
    list = [];
  };
  const append = (parts: string[], text: string) => {
    const last = parts[parts.length - 1];
    if (last && /\p{L}-$/u.test(last) && /^\p{Ll}/u.test(text)) parts[parts.length - 1] = last.slice(0, -1) + text;
    else parts.push(text);
  };

  let prev: Line | undefined;
  for (const l of kept) {
    const samePage = prev?.page === l.page;
    const gap = prev && samePage ? prev.y - l.y : 0;
    const bigGap = prev !== undefined && samePage && gap > 1.7 * Math.max(prev.size, l.size);
    const isHeading = headingSizes.includes(l.size) && l.size >= body * 1.12 && l.text.length <= 120;

    if (isHeading) {
      flushPara();
      flushList();
      blocks.push(`${'#'.repeat(levelOf(l.size))} ${l.text}`);
    } else if (BULLET.test(l.text) || NUMBERED.test(l.text)) {
      flushPara();
      list.push(BULLET.test(l.text) ? `- ${l.text.replace(BULLET, '')}` : l.text);
    } else if (list.length && !bigGap) {
      // Continuação do item de lista anterior.
      list[list.length - 1] = `${list[list.length - 1]!} ${l.text}`;
    } else {
      flushList();
      const endedSentence = prev && !samePage && /[.!?:;]$/.test(para[para.length - 1] ?? '');
      if (bigGap || endedSentence) flushPara();
      append(para, l.text);
    }
    prev = l;
  }
  flushPara();
  flushList();
  return blocks.join('\n\n');
}
