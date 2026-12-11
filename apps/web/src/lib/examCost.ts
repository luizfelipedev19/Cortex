/** Quantas questões a IA gera por chamada (o limite do servidor). */
export const QUESTIONS_PER_CALL = 10;
/** Tokens aproximados: enunciado + 4 alternativas + explicação por alternativa. */
const OUT_PER_QUESTION = 420;
/** Instruções + pedido + lista de enunciados já gerados, por chamada. */
const IN_PER_CALL = 1500;
const SECONDS_PER_CALL = 30;

export interface Prices {
  /** US$ por 1 milhão de tokens de entrada e de saída; null = a pessoa não informou. */
  inPerM: number | null;
  outPerM: number | null;
}

export interface CostEstimate {
  questions: number;
  /** Chamadas à IA só para gerar as questões (o plano da prova já foi feito). */
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Tempo aproximado de espera, em minutos. */
  minutes: number;
  /** Custo em dólares se os preços foram informados. */
  usd: number | null;
}

/** Estimativa (não promessa): os tokens reais dependem do modelo e do tamanho das questões que ele escreve. */
export function estimateExamCost(counts: number[], prices: Prices = { inPerM: null, outPerM: null }): CostEstimate {
  const valid = counts.filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.floor(n));
  const questions = valid.reduce((n, c) => n + c, 0);
  const calls = valid.reduce((n, c) => n + Math.ceil(c / QUESTIONS_PER_CALL), 0);
  const inputTokens = calls * IN_PER_CALL;
  const outputTokens = questions * OUT_PER_QUESTION;
  const usd = prices.inPerM !== null && prices.outPerM !== null ? (inputTokens / 1e6) * prices.inPerM + (outputTokens / 1e6) * prices.outPerM : null;
  return { questions, calls, inputTokens, outputTokens, minutes: Math.max(1, Math.ceil((calls * SECONDS_PER_CALL) / 60)), usd };
}

export const formatTokens = (n: number): string => (n >= 1000 ? `${(Math.round(n / 100) / 10).toLocaleString('pt-BR')} mil` : String(n));

export function formatUsd(v: number): string {
  if (v < 0.01) return 'menos de US$ 0,01';
  return `US$ ${v.toFixed(2).replace('.', ',')}`;
}
