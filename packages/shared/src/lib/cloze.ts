const CLOZE_SOURCE = String.raw`\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}`;

// Regex nova por chamada: com a flag g o lastIndex é estado compartilhado.
const re = () => new RegExp(CLOZE_SOURCE, 'g');

export function clozeNumbers(md: string): number[] {
  const set = new Set<number>();
  for (const m of md.matchAll(re())) set.add(Number(m[1]));
  return [...set].sort((a, b) => a - b);
}

export function clozeFront(md: string, n: number): string {
  return md.replace(re(), (_m, num: string, answer: string, hint?: string) =>
    Number(num) === n ? `**[${hint ?? '...'}]**` : answer,
  );
}

export function clozeBack(md: string, n: number): string {
  return md.replace(re(), (_m, num: string, answer: string) =>
    Number(num) === n ? `**${answer}**` : answer,
  );
}
