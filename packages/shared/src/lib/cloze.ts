export const MAX_CLOZE_NUMBER = 999;
export const MAX_CLOZE_DELETIONS = 100;

interface Deletion {
  start: number;
  end: number;
  n: number;
  answer: string;
  hint: string | undefined;
}

const isDigit = (code: number): boolean => code >= 48 && code <= 57;

// Scanner linear (indexOf, sem backtracking) de `{{c<N>::resposta[::dica]}}`, N em 1..999.
// A resposta termina no primeiro `::` antes do primeiro `}}` seguinte (dali até o `}}` é a dica);
// sem `}}` adiante não há mais lacunas, o que mantém o custo O(n) mesmo com entrada hostil.
// Uma regex equivalente com quantificadores preguiçosos é quadrática/pior (ReDoS).
function scan(md: string): Deletion[] {
  const out: Deletion[] = [];
  let i = 0;
  // Cache do próximo `::`: sem ele, cada lacuna reprocuraria até o fim do texto (quadrático).
  let sepAt = md.indexOf('::');
  for (;;) {
    const open = md.indexOf('{{c', i);
    if (open === -1) break;
    let p = open + 3;
    while (p < md.length && isDigit(md.charCodeAt(p))) p++;
    const n = p > open + 3 ? Number(md.slice(open + 3, p)) : 0;
    if (n < 1 || n > MAX_CLOZE_NUMBER || md.charCodeAt(p) !== 58 || md.charCodeAt(p + 1) !== 58) {
      i = open + 3;
      continue;
    }
    const bodyStart = p + 2;
    const close = md.indexOf('}}', bodyStart);
    if (close === -1) break;
    if (sepAt !== -1 && sepAt < bodyStart) sepAt = md.indexOf('::', bodyStart);
    const sep = sepAt;
    if (sep !== -1 && sep + 2 <= close) {
      out.push({
        start: open,
        end: close + 2,
        n,
        answer: md.slice(bodyStart, sep),
        hint: md.slice(sep + 2, close),
      });
    } else {
      out.push({ start: open, end: close + 2, n, answer: md.slice(bodyStart, close), hint: undefined });
    }
    i = close + 2;
  }
  return out;
}

export function clozeNumbers(md: string): number[] {
  return [...new Set(scan(md).map((d) => d.n))].sort((a, b) => a - b);
}

function render(md: string, render: (d: Deletion) => string): string {
  let out = '';
  let last = 0;
  for (const d of scan(md)) {
    out += md.slice(last, d.start) + render(d);
    last = d.end;
  }
  return out + md.slice(last);
}

export function clozeFront(md: string, n: number): string {
  return render(md, (d) => (d.n === n ? `**[${d.hint ?? '...'}]**` : d.answer));
}

export function clozeBack(md: string, n: number): string {
  return render(md, (d) => (d.n === n ? `**${d.answer}**` : d.answer));
}
