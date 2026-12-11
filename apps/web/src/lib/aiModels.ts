export type ModelTier = 'strong' | 'light' | 'unknown';

export interface ModelAdvice {
  tier: ModelTier;
  text: string;
}

/** Modelos recomendados para montar provas (raciocinam melhor e erram menos fatos). */
export const RECOMMENDED_FOR_EXAMS = ['GPT-5 ou GPT-4.1', 'Claude Sonnet ou Opus', 'Gemini Pro', 'Llama 70B ou maior', 'DeepSeek V3/R1'];

// Pequenos ou "rápidos": bons para rascunho, mas tendem a errar fatos e gabaritos.
// "mini" só como palavra inteira: o nome "gemini" não conta.
const LIGHT = /((?<![a-z])(mini|nano|lite|small|tiny)(?![a-z])|haiku|flash|instant|\b(1|3|7|8)b\b|-(1|3|7|8)b)/i;
const STRONG = /(gpt-5|gpt-4\.1|gpt-4o|\bo[134]\b|o3|claude.*(sonnet|opus)|fable|opus|sonnet|gemini.*pro|\b(32|70|72|120|235|405)b\b|-(32|70|72|120|235|405)b|deepseek|large|command-r-plus)/i;

/** Avalia pelo nome se o modelo configurado é adequado para montar provas. É uma dica, não uma garantia. */
export function modelAdvice(model: string | null | undefined): ModelAdvice {
  const m = (model ?? '').trim();
  if (!m) return { tier: 'unknown', text: 'Configure um modelo em Configurações → Inteligência artificial.' };
  if (LIGHT.test(m)) {
    return {
      tier: 'light',
      text: `“${m}” é um modelo pequeno ou rápido: serve para rascunho, mas tende a errar fatos e gabaritos. Para provas, prefira um modelo mais forte.`,
    };
  }
  if (STRONG.test(m)) return { tier: 'strong', text: `“${m}” é um bom tipo de modelo para montar provas. Ainda assim, confira as questões.` };
  return { tier: 'unknown', text: `Não conheço o modelo “${m}”. Se as questões vierem fracas, tente um dos recomendados.` };
}
