import type { AiProtocol } from '@cortex/shared';
import { AppError } from '../../lib/errors.js';
import { SafeHttpError, safePostJson } from '../../lib/safe-https.js';

export interface AiConfig {
  protocol: AiProtocol;
  baseUrl: string;
  model: string;
  apiKey: string;
  /** Valores escolhidos pela pessoa: se existirem, valem no lugar do padrão de cada função. */
  maxTokens?: number | null;
  temperature?: number | null;
}

interface Quirk {
  tokensKey: 'max_tokens' | 'max_completion_tokens';
  noTemperature: boolean;
}
const QUIRKS = new Map<string, Quirk>();
const hostOf = (base: string): string => {
  try {
    return new URL(base).hostname;
  } catch {
    return '';
  }
};

const join = (base: string, path: string) => `${base.replace(/\/+$/, '')}${path}`;

/** Erros do provedor viram códigos nossos: o corpo da resposta nunca vai para o log nem para o cliente. */
/** Motivo curto que o provedor informou (ajuda a achar modelo errado); a chave é removida por precaução. */
function providerReason(text: string, apiKey: string): string | undefined {
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    const err = data.error as Record<string, unknown> | string | undefined;
    const raw =
      typeof err === 'string' ? err : typeof err?.message === 'string' ? err.message : typeof data.detail === 'string' ? data.detail : typeof data.message === 'string' ? data.message : '';
    const clean = raw.split(apiKey).join('***').replace(/\s+/g, ' ').trim().slice(0, 200);
    return clean || undefined;
  } catch {
    return undefined;
  }
}

function failFromStatus(status: number, text: string, apiKey: string): never {
  if (status === 401 || status === 403) throw new AppError(502, 'ai_auth');
  if (status === 404) throw new AppError(502, 'ai_model_not_found', providerReason(text, apiKey));
  if (status === 429) throw new AppError(502, 'ai_rate_limited', providerReason(text, apiKey));
  if (status >= 400 && status < 500) throw new AppError(502, 'ai_bad_request', providerReason(text, apiKey));
  throw new AppError(502, 'ai_provider_error');
}

/** O texto vem como string, como lista de partes ({type:'text', text}) ou, em modelos de raciocínio, em outro campo. */
function textFromOpenAi(data: unknown): string | null {
  const choice = (data as { choices?: { message?: Record<string, unknown> }[] })?.choices?.[0];
  const msg = choice?.message;
  if (!msg) return null;
  const parts = (v: unknown): string => {
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map((p) => (typeof p === 'string' ? p : typeof (p as { text?: unknown })?.text === 'string' ? (p as { text: string }).text : '')).join('');
    return '';
  };
  // Só o `content`: o raciocínio do modelo (reasoning_content) não é a resposta e nunca deve ser lido como tal.
  const text = parts(msg.content).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return text || null;
}

/** Resumo do formato recebido (sem o conteúdo) para a pessoa saber o que o modelo devolveu. */
function describeShape(data: unknown): string {
  const d = data as { choices?: { finish_reason?: unknown; message?: Record<string, unknown> }[]; error?: unknown };
  const c = d?.choices?.[0];
  if (!c) return `sem "choices" (campos: ${Object.keys(d ?? {}).slice(0, 6).join(', ') || 'nenhum'})`;
  const cut = c.finish_reason === 'length';
  return (
    `sem texto na resposta (finish_reason: ${String(c.finish_reason ?? '?')}; campos: ${Object.keys(c.message ?? {}).slice(0, 6).join(', ') || 'nenhum'})` +
    (cut ? '. O modelo gastou o limite de texto raciocinando' : '')
  );
}

function textFromAnthropic(data: unknown): string | null {
  const blocks = (data as { content?: { type?: string; text?: unknown }[] })?.content;
  if (!Array.isArray(blocks)) return null;
  const text = blocks.map((b) => (b?.type === 'text' && typeof b.text === 'string' ? b.text : '')).join('');
  return text || null;
}

/** Uma ida ao provedor: devolve o texto (ou null) e, se não houver texto, o resumo do que veio. */
async function callOnce(
  cfg: AiConfig,
  system: string,
  user: string,
  maxTokens: number,
  temperature: number,
  extra: Record<string, unknown>,
): Promise<{ text: string | null; shape: string; cut: boolean }> {
  const anthropic = cfg.protocol === 'anthropic';
  const url = join(cfg.baseUrl, anthropic ? '/v1/messages' : '/chat/completions');
  const headers: Record<string, string> = anthropic
    ? { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${cfg.apiKey}` };
  // Modelos novos da OpenAI (gpt-5.x, o-series) recusam `max_tokens` (querem `max_completion_tokens`) e só aceitam a
  // temperatura padrão. Cada provedor/modelo é aprendido uma vez pelo erro 400 e lembrado, sem a pessoa configurar nada.
  const quirkKey = `${cfg.baseUrl}|${cfg.model}`;
  const quirk = QUIRKS.get(quirkKey) ?? { tokensKey: hostOf(cfg.baseUrl) === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens', noTemperature: false };
  const buildBody = () =>
    anthropic
      ? { model: cfg.model, max_tokens: maxTokens, temperature: Math.min(1, temperature), system, messages: [{ role: 'user', content: user }] }
      : {
          model: cfg.model,
          [quirk.tokensKey]: maxTokens,
          ...(quirk.noTemperature ? {} : { temperature }),
          ...extra,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        };

  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      // Modelos grandes e de raciocínio levam minutos para escrever várias questões: prazo de 3 min por chamada.
      res = await safePostJson(url, headers, buildBody(), { timeoutMs: 180_000 });
    } catch (e) {
      if (e instanceof SafeHttpError) {
        if (e.code === 'blocked_address' || e.code === 'invalid_url') throw new AppError(400, 'ai_invalid_endpoint');
        if (e.code === 'timeout') throw new AppError(504, 'ai_timeout');
        if (e.code === 'too_large') throw new AppError(502, 'ai_provider_error');
      }
      throw new AppError(502, 'ai_unreachable');
    }
    if (anthropic || res.status !== 400 || attempt >= 2) break;
    const reason = res.text.toLowerCase();
    if (quirk.tokensKey === 'max_tokens' && reason.includes('max_completion_tokens')) {
      quirk.tokensKey = 'max_completion_tokens';
    } else if (!quirk.noTemperature && reason.includes('temperature')) {
      quirk.noTemperature = true;
    } else {
      break;
    }
    QUIRKS.set(quirkKey, quirk);
  }
  if (res.status < 200 || res.status >= 300) failFromStatus(res.status, res.text, cfg.apiKey);

  let data: unknown;
  try {
    data = JSON.parse(res.text);
  } catch {
    throw new AppError(502, 'ai_bad_response', `a resposta não é JSON (início: ${res.text.slice(0, 60).replace(/\s+/g, ' ')})`);
  }
  const text = anthropic ? textFromAnthropic(data) : textFromOpenAi(data);
  const cut = (data as { choices?: { finish_reason?: unknown }[] })?.choices?.[0]?.finish_reason === 'length';
  return { text, shape: text ? '' : describeShape(data), cut };
}

/**
 * Uma chamada de "completar texto" ao provedor da pessoa. Devolve o texto da resposta.
 * Modelos de raciocínio podem gastar todo o limite pensando e não responder: nesse caso tenta uma segunda vez
 * pedindo para não raciocinar (`enable_thinking: false`, aceito por vários provedores) e com mais espaço.
 */
export async function complete(
  cfg: AiConfig,
  system: string,
  user: string,
  opts: { maxTokens?: number; temperature?: number } = {},
): Promise<string> {
  const maxTokens = cfg.maxTokens ?? opts.maxTokens ?? 4000;
  const temperature = cfg.temperature ?? opts.temperature ?? 0.7;
  const first = await callOnce(cfg, system, user, maxTokens, temperature, {});
  if (first.text) return first.text;
  if (!first.cut || cfg.protocol !== 'openai') throw new AppError(502, 'ai_bad_response', first.shape);

  let second: Awaited<ReturnType<typeof callOnce>> | null = null;
  try {
    // OpenAI usa `reasoning_effort`; os demais provedores compatíveis aceitam o `enable_thinking` do template.
    const lessThinking = hostOf(cfg.baseUrl) === 'api.openai.com' ? { reasoning_effort: 'low' } : { chat_template_kwargs: { enable_thinking: false } };
    second = await callOnce(cfg, system, user, maxTokens * 2, temperature, lessThinking);
  } catch (e) {
    // O provedor recusou o parâmetro extra: o erro útil continua sendo o da primeira resposta.
    if (!(e instanceof AppError) || e.statusCode === 400 || e.statusCode === 504) throw e;
    if (e.code !== 'ai_bad_request') throw e;
  }
  if (second?.text) return second.text;
  throw new AppError(502, 'ai_reasoning_cut', first.shape);
}

/** Lista os modelos que o provedor oferece (GET /models), só os nomes; segue a paginação da Anthropic. */
export async function listModels(cfg: AiConfig): Promise<string[]> {
  const anthropic = cfg.protocol === 'anthropic';
  const base = join(cfg.baseUrl, anthropic ? '/v1/models?limit=1000' : '/models');
  const headers: Record<string, string> = anthropic
    ? { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${cfg.apiKey}` };
  const ids = new Set<string>();
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    let res;
    try {
      res = await safePostJson(after ? `${base}&after_id=${encodeURIComponent(after)}` : base, headers, undefined, { method: 'GET', timeoutMs: 20_000 });
    } catch (e) {
      if (e instanceof SafeHttpError && (e.code === 'blocked_address' || e.code === 'invalid_url')) {
        throw new AppError(400, 'ai_invalid_endpoint');
      }
      throw new AppError(502, 'ai_unreachable');
    }
    if (res.status < 200 || res.status >= 300) failFromStatus(res.status, res.text, cfg.apiKey);
    let data: { data?: { id?: unknown }[]; has_more?: unknown; last_id?: unknown };
    try {
      data = JSON.parse(res.text);
    } catch {
      throw new AppError(502, 'ai_bad_response');
    }
    for (const m of data.data ?? []) {
      // O Gemini devolve "models/gemini-…", mas o chat aceita (e a pessoa espera ver) o nome sem o prefixo.
      if (typeof m.id === 'string' && m.id) ids.add(m.id.replace(/^models\//, '').slice(0, 120));
    }
    if (!anthropic || data.has_more !== true || typeof data.last_id !== 'string') break;
    after = data.last_id;
  }
  return [...ids].slice(0, 2000).sort();
}

/** Tira cercas de código e texto solto em volta do JSON que o modelo devolveu. */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  // Trecho da resposta para a pessoa ver o que veio (é texto do próprio modelo, sem a chave).
  const peek = `início da resposta: “${cleaned.trim().slice(0, 140).replace(/\s+/g, ' ')}”`;
  const starts = [cleaned.indexOf('{'), cleaned.indexOf('[')].filter((i) => i >= 0);
  if (starts.length === 0) throw new AppError(502, 'ai_bad_response', `a IA não devolveu JSON (${peek}). Se o início parece raciocínio ("thinking process"), o modelo é de raciocínio e gastou o limite pensando`);
  const start = Math.min(...starts);
  const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (end <= start) throw new AppError(502, 'ai_bad_response', `JSON incompleto, talvez cortado (${peek})`);
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new AppError(502, 'ai_bad_response', `JSON inválido, talvez cortado (${peek}). Se o início parece raciocínio ("thinking process"), o modelo é de raciocínio e gastou o limite pensando`);
  }
}
