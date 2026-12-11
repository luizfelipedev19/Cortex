import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn<(...args: unknown[]) => Promise<{ status: number; text: string }>>();
vi.mock('../src/lib/safe-https.js', async (orig) => {
  const real = await orig<typeof import('../src/lib/safe-https.js')>();
  return { ...real, safePostJson: (...a: unknown[]) => post(...a) };
});

const { complete } = await import('../src/modules/ai/client.js');

const ok = (content = 'OK') => ({ status: 200, text: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }) });
const bad = (message: string) => ({ status: 400, text: JSON.stringify({ error: { message } }) });
const bodyOf = (i: number) => post.mock.calls[i]![2] as Record<string, unknown>;

beforeEach(() => post.mockReset());

describe('modelos novos da OpenAI', () => {
  const cfg = { protocol: 'openai' as const, baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.2', apiKey: 'k-12345678' };

  it('na OpenAI já começa com max_completion_tokens', async () => {
    post.mockResolvedValueOnce(ok());
    await complete({ ...cfg, model: 'gpt-x1' }, 's', 'u', { maxTokens: 500 });
    expect(bodyOf(0)).toMatchObject({ max_completion_tokens: 500 });
    expect(bodyOf(0)).not.toHaveProperty('max_tokens');
  });

  it('temperatura não aceita: tenta de novo sem ela e lembra para as próximas chamadas', async () => {
    post.mockResolvedValueOnce(bad("Unsupported value: 'temperature' does not support 2 with this model. Only the default (1) value is supported."));
    post.mockResolvedValueOnce(ok('depois'));
    expect(await complete({ ...cfg, model: 'gpt-t' }, 's', 'u', { temperature: 2 })).toBe('depois');
    expect(bodyOf(0)).toHaveProperty('temperature', 2);
    expect(bodyOf(1)).not.toHaveProperty('temperature');

    post.mockResolvedValueOnce(ok('direto'));
    expect(await complete({ ...cfg, model: 'gpt-t' }, 's', 'u', { temperature: 2 })).toBe('direto');
    expect(post).toHaveBeenCalledTimes(3);
    expect(bodyOf(2)).not.toHaveProperty('temperature');
  });
});

describe('outros provedores compatíveis', () => {
  const cfg = { protocol: 'openai' as const, baseUrl: 'https://api.outro.com/v1', model: 'nova-1', apiKey: 'k-12345678' };

  it('começa com max_tokens e troca por max_completion_tokens se o provedor pedir', async () => {
    post.mockResolvedValueOnce(bad("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."));
    post.mockResolvedValueOnce(ok('certo'));
    expect(await complete(cfg, 's', 'u', { maxTokens: 300 })).toBe('certo');
    expect(bodyOf(0)).toHaveProperty('max_tokens', 300);
    expect(bodyOf(1)).toHaveProperty('max_completion_tokens', 300);
    expect(bodyOf(1)).not.toHaveProperty('max_tokens');
  });

  it('erro 400 que não é desses continua sendo erro (sem laço de tentativas)', async () => {
    post.mockResolvedValue(bad('model not found for account'));
    await expect(complete({ ...cfg, model: 'outro-2' }, 's', 'u')).rejects.toMatchObject({ code: 'ai_bad_request' });
    expect(post).toHaveBeenCalledTimes(1);
  });
});
