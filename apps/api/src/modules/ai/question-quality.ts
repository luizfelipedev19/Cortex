/** Peças puras que melhoram a qualidade das questões geradas por IA: variedade, repetição e explicação. */

/** Estilos de enunciado. Cada questão do lote recebe um estilo diferente, o que evita uma lista de "o que é X?". */
export const STYLES = [
  'cenário prático: uma situação real de trabalho ou prova, com os dados necessários, e a pergunta é qual a melhor ação ou escolha',
  'diagnóstico de erro: algo deu errado (mensagem, sintoma ou resultado inesperado) e a pessoa deve achar a causa ou a correção',
  'comparação: diferença entre dois conceitos ou ferramentas parecidos, em um caso em que a diferença muda a resposta',
  'consequência: "o que acontece se…" com um comando, configuração ou decisão específica',
  'melhor opção sob restrição: custo, segurança, desempenho ou prazo limitam a escolha, e é preciso avaliar o trade-off',
  'identificar o erro: um trecho (comando, código, configuração, raciocínio) contém um erro sutil e a pessoa deve apontá-lo',
  'aplicação de conceito: usar uma regra ou conceito em um caso concreto, sem citar o nome do conceito no enunciado',
] as const;

/** Escolhe `count` estilos, rodando pela lista a partir de um ponto aleatório (mesmo lote nunca repete até esgotar a lista). */
export function pickStyles(count: number, rand: () => number = Math.random): string[] {
  const start = Math.floor(rand() * STYLES.length);
  return Array.from({ length: count }, (_, i) => STYLES[(start + i) % STYLES.length]!);
}

const STOP = new Set(
  'a o as os um uma uns umas de do da dos das em no na nos nas por para com sem sobre entre e ou que qual quais como se ao aos à às é são foi ser seu sua seus suas esta este isso isto pode podem deve devem quando onde mais menos já não sim também'.split(' '),
);

const words = (s: string): Set<string> =>
  new Set(
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );

/** Semelhança de 0 a 1 entre dois textos (conjunto de palavras significativas). */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.size === 0 || wb.size === 0) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

/**
 * Separa o que é novo do que repete (ou parafraseia) algo já existente ou já aceito neste lote.
 * `existing` são enunciados de antes (do banco e dos lotes anteriores).
 */
export function dropRepeats<T extends { statementMd: string }>(items: T[], existing: string[], threshold = 0.55): { kept: T[]; repeated: number } {
  const seen = [...existing];
  const kept: T[] = [];
  let repeated = 0;
  for (const it of items) {
    if (seen.some((s) => similarity(s, it.statementMd) >= threshold)) {
      repeated++;
      continue;
    }
    seen.push(it.statementMd);
    kept.push(it);
  }
  return { kept, repeated };
}

/** Embaralha as alternativas (cópia): modelos tendem a pôr a correta quase sempre na mesma posição. */
export function shuffled<T>(arr: readonly T[], rand: () => number = Math.random): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface OptionWithWhy {
  textMd: string;
  isCorrect: boolean;
  why?: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Explicação final da questão: o conceito, mais "por que cada alternativa errada está errada".
 * Usa o texto da alternativa (e não a letra), porque a ordem das alternativas muda a cada exibição.
 */
export function composeExplanation(concept: string, options: OptionWithWhy[]): string {
  const wrong = options.filter((o) => !o.isCorrect && o.why && o.why.trim());
  const parts = [concept.trim()];
  if (wrong.length > 0) {
    parts.push('**Por que as outras estão erradas:**\n' + wrong.map((o) => `- **${clip(o.textMd.trim(), 80)}:** ${o.why!.trim()}`).join('\n'));
  }
  return parts.filter(Boolean).join('\n\n').slice(0, 5000);
}

const LEVELS = {
  easy: 'FÁCIL: reconhecer o conceito certo numa situação simples e direta, com uma única ideia envolvida.',
  medium: 'MÉDIA: aplicar um conceito num cenário com contexto, escolhendo a melhor opção entre alternativas parecidas.',
  hard: 'DIFÍCIL: cenário com restrições, exceções ou duas ideias combinadas; os distratores são erros que quem estudou pela metade comete.',
} as const;

export function difficultyGuide(d: 'easy' | 'medium' | 'hard' | 'mixed'): string {
  if (d === 'mixed') return `Misture os níveis:\n- ${LEVELS.easy}\n- ${LEVELS.medium}\n- ${LEVELS.hard}`;
  return LEVELS[d];
}
