const letter = (i: number) => String.fromCharCode(65 + i);

export function examItemToCardMd(i: {
  statementMd: string;
  options: { id: string; textMd: string }[];
  correctIds: string[];
  explanationMd: string;
}): { frontMd: string; backMd: string } {
  const frontMd = `${i.statementMd}\n\n${i.options.map((o, k) => `${letter(k)}) ${o.textMd}`).join('\n')}`;
  const correct = new Set(i.correctIds);
  const letters = i.options.flatMap((o, k) => (correct.has(o.id) ? [letter(k)] : []));
  let backMd = `**Resposta:** ${letters.join(', ')}`;
  if (i.explanationMd.trim().length > 0) backMd += `\n\n${i.explanationMd}`;
  return { frontMd, backMd };
}
