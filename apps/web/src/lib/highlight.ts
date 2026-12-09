const fold = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Compara sem diferenciar maiúsculas nem acentos; cada caractere vira exatamente um, então os índices valem para o texto original. */
function foldKeepingLength(text: string): string {
  let out = '';
  for (const ch of text) out += fold(ch)[0] ?? ch;
  return out;
}

/** Intervalos [início, fim) de cada ocorrência de `term` em `text`. */
export function findMatches(text: string, term: string): [number, number][] {
  const needle = foldKeepingLength(term.trim());
  if (needle.length < 2) return [];
  const hay = foldKeepingLength(text);
  const out: [number, number][] = [];
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
    out.push([i, i + needle.length]);
  }
  return out;
}

/**
 * Marca (<mark>) as ocorrências de `term` dentro de `root` e devolve a primeira, ou null.
 * Só mexe em nós de texto, nunca interpreta o conteúdo como HTML.
 */
export function highlightIn(root: HTMLElement, term: string): HTMLElement | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('mark, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  let first: HTMLElement | null = null;
  for (const node of nodes) {
    const text = node.data;
    const matches = findMatches(text, term);
    if (matches.length === 0) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const [s, e] of matches) {
      frag.append(text.slice(last, s));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(s, e);
      first ??= mark;
      frag.append(mark);
      last = e;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  return first;
}
