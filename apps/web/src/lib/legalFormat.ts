export type Inline = { kind: 'text' | 'bold' | 'todo'; text: string };

/** Lacunas a preencher: [EM MAIÚSCULAS] (também com acentos, barras e vírgulas). */
const TODO = /^\[[A-ZÀ-Ú0-9 /.,\-ÇÃÕ]+\]$/;

/** Divide um texto em pedaços comuns, **negrito** e [LACUNAS]; o resto fica como texto puro (nunca HTML). */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|(\[[^\]]+\])/g;
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m.index > last) out.push({ kind: 'text', text: src.slice(last, m.index) });
    if (m[1] !== undefined) {
      // O negrito pode conter lacunas (ex.: **[E-MAIL]**): elas continuam destacadas.
      for (const inner of parseInline(m[1])) out.push(inner.kind === 'text' ? { kind: 'bold', text: inner.text } : inner);
    } else if (TODO.test(m[2]!)) out.push({ kind: 'todo', text: m[2]! });
    else out.push({ kind: 'text', text: m[2]! });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ kind: 'text', text: src.slice(last) });
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Mesma conversão em HTML (usada pelo gerador da landing). Tudo é escapado. */
export function inlineToHtml(src: string): string {
  return parseInline(src)
    .map((i) => (i.kind === 'bold' ? `<strong>${esc(i.text)}</strong>` : i.kind === 'todo' ? `<mark class="todo">${esc(i.text)}</mark>` : esc(i.text)))
    .join('');
}
