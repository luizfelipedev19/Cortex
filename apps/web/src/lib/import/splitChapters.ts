export interface Chapter {
  title: string;
  bodyMd: string;
}

const MAX_TITLE = 200;

/** Remove marcação inline do título (negrito, itálico, código, links) para virar texto puro. */
function plainTitle(raw: string): string {
  return raw
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+#+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE);
}

/**
 * Divide um Markdown em capítulos, um por título de nível 1 (`# Título`), como as páginas de
 * um Docusaurus. Linhas dentro de blocos de código não contam. O título do capítulo sai do corpo
 * (a nota já tem campo de título); texto antes do primeiro `# ` vira um capítulo de abertura.
 */
export function splitChapters(markdown: string, fallbackTitle: string): Chapter[] {
  const chapters: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } = { title: '', lines: [] };
  let fence: string | null = null;

  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1]![0]!;
      if (fence === null) fence = mark;
      else if (fence === mark) fence = null;
    }
    const heading = fence === null ? /^ {0,3}#[ \t]+(.+?)\s*$/.exec(line) : null;
    if (heading) {
      chapters.push(current);
      current = { title: plainTitle(heading[1]!), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  chapters.push(current);

  const out: Chapter[] = [];
  for (const c of chapters) {
    const bodyMd = c.lines.join('\n').trim();
    if (!c.title && !bodyMd) continue;
    out.push({ title: c.title || fallbackTitle, bodyMd });
  }
  if (out.length === 0) return [{ title: fallbackTitle, bodyMd: '' }];
  return out;
}
