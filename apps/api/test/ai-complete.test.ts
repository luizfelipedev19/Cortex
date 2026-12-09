import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn<(...args: unknown[]) => Promise<{ status: number; text: string }>>();
vi.mock('../src/lib/safe-https.js', async (orig) => {
  const real = await orig<typeof import('../src/lib/safe-https.js')>();
  return { ...real, safePostJson: (...a: unknown[]) => post(...a) };
});

const { complete } = await import('../src/modules/ai/client.js');
const cfg = { protocol: 'openai' as const, baseUrl: 'https://api.exemplo.com/v1', model: 'm', apiKey: 'k-12345678' };

const reply = (message: Record<string, unknown>, finish = 'stop') =>
  ({ status: 200, text: JSON.stringify({ choices: [{ finish_reason: finish, message }] }) });

beforeEach(() => post.mockReset());

describe('complete', () => {
  it('devolve o texto normal sem segunda chamada', async () => {
    post.mockResolvedValueOnce(reply({ content: 'OK' }));
    expect(await complete(cfg, 's', 'u')).toBe('OK');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('modelo que só raciocinou: tenta de novo sem raciocínio e com mais espaço', async () => {
    post.mockResolvedValueOnce(reply({ content: null, reasoning_content: 'pensando...' }, 'length'));
    post.mockResolvedValueOnce(reply({ content: '{"ok":true}' }));
    expect(await complete(cfg, 's', 'u', { maxTokens: 100 })).toBe('{"ok":true}');
    const second = post.mock.calls[1]![2] as { max_tokens: number; chat_template_kwargs: unknown };
    expect(second.max_tokens).toBe(200);
    expect(second.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it('nunca usa o raciocínio como resposta; sem texto nas duas tentativas dá ai_reasoning_cut', async () => {
    post.mockResolvedValue(reply({ content: '', reasoning_content: 'Here is a thinking process' }, 'length'));
    await expect(complete(cfg, 's', 'u')).rejects.toMatchObject({ code: 'ai_reasoning_cut' });
  });

  it('sem corte por tamanho e sem texto: ai_bad_response, sem segunda chamada', async () => {
    post.mockResolvedValueOnce(reply({ content: '' }, 'stop'));
    await expect(complete(cfg, 's', 'u')).rejects.toMatchObject({ code: 'ai_bad_response' });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('remove blocos <think> do texto', async () => {
    post.mockResolvedValueOnce(reply({ content: '<think>hmm</think>{"a":1}' }));
    expect(await complete(cfg, 's', 'u')).toBe('{"a":1}');
  });
});
