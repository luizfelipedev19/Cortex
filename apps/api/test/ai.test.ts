import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

// O provedor de IA é simulado: nenhum teste sai para a internet.
const completeMock = vi.fn<(...args: unknown[]) => Promise<string>>();
vi.mock('../src/modules/ai/client.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/modules/ai/client.js')>();
  return { ...real, complete: (...args: unknown[]) => completeMock(...args) };
});

let h: Harness;
let b: TestUser;
const KEY = 'nvapi-ABCDEFGH-1234567890-wxyz';

const settings = { provider: 'nvidia', protocol: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'meta/llama-3.3-70b-instruct' };

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});

afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

beforeEach(() => completeMock.mockReset());

describe('configuração da chave de IA', () => {
  it('começa sem configuração', async () => {
    const res = await h.api('GET', '/ai/settings');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ configured: false, keyHint: null });
  });

  it('salva, devolve só o final da chave e guarda cifrada', async () => {
    const put = await h.api('PUT', '/ai/settings', { ...settings, apiKey: KEY });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ configured: true, provider: 'nvidia', keyHint: '••••wxyz' });
    expect(put.body).not.toContain(KEY);
    expect((await h.api('GET', '/ai/settings')).body).not.toContain(KEY);

    const rows = await h.prisma.$queryRawUnsafe<{ key_enc: string }[]>('SELECT key_enc FROM ai_settings WHERE user_id = @P1', h.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.key_enc).not.toContain('nvapi');
    expect(rows[0]!.key_enc.startsWith('v1.')).toBe(true);
  });

  it('atualiza modelo sem reenviar a chave (a anterior é mantida)', async () => {
    const res = await h.api('PUT', '/ai/settings', { ...settings, model: 'outro/modelo' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ model: 'outro/modelo', keyHint: '••••wxyz' });
  });

  it('mudar o endereço ou o formato exige informar a chave de novo (a salva não é reaproveitada)', async () => {
    expect((await h.api('PUT', '/ai/settings', { ...settings, baseUrl: 'https://servidor-do-atacante.exemplo.com/v1', model: 'outro/modelo' })).statusCode).toBe(400);
    expect((await h.api('PUT', '/ai/settings', { ...settings, protocol: 'anthropic', model: 'outro/modelo' })).statusCode).toBe(400);
    // com a chave nova, passa
    const ok = await h.api('PUT', '/ai/settings', { ...settings, baseUrl: 'https://api.groq.com/openai/v1/', apiKey: KEY });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ baseUrl: 'https://api.groq.com/openai/v1' });
    // volta ao original com a chave
    expect((await h.api('PUT', '/ai/settings', { ...settings, model: 'outro/modelo', apiKey: KEY })).statusCode).toBe(200);
  });

  it('recusa endereço sem HTTPS, com usuário/senha ou malformado', async () => {
    for (const baseUrl of ['http://api.exemplo.com/v1', 'https://user:pw@api.exemplo.com', 'ftp://x.com', 'nao-e-url', 'https://x.com/v1?a=1']) {
      expect((await h.api('PUT', '/ai/settings', { ...settings, baseUrl, apiKey: KEY })).statusCode).toBe(400);
    }
  });

  it('outra conta não vê a configuração nem a chave', async () => {
    const res = await b.api('GET', '/ai/settings');
    expect(res.json()).toMatchObject({ configured: false, keyHint: null });
    expect((await b.api('POST', '/ai/test')).statusCode).toBe(409);
    // sem chave própria, salvar sem apiKey não herda a de ninguém
    expect((await b.api('PUT', '/ai/settings', settings)).statusCode).toBe(400);
  });

  it('teste de conexão usa o provedor simulado e não vaza a chave em erro', async () => {
    completeMock.mockResolvedValueOnce('OK');
    expect((await h.api('POST', '/ai/test')).json()).toEqual({ ok: true, message: 'Conexão funcionando.' });
    const cfg = completeMock.mock.calls[0]![0] as { apiKey: string; baseUrl: string };
    expect(cfg.apiKey).toBe(KEY);
    expect(cfg.baseUrl).toBe(settings.baseUrl);
  });
});

describe('gerar questões', () => {
  const good = {
    questions: [
      { type: 'single', statementMd: 'Qual serviço guarda objetos?', options: [{ textMd: 'S3', isCorrect: true }, { textMd: 'EC2', isCorrect: false }, { textMd: 'RDS', isCorrect: false }, { textMd: 'VPC', isCorrect: false }], explanationMd: 'S3 é armazenamento de objetos.', difficulty: 'easy' },
      { type: 'true_false', statementMd: 'S3 é um banco relacional.', correctAnswer: false, explanationMd: 'Não é.', difficulty: 'medium' },
      // inválidas: duas corretas, sem enunciado, tipo não pedido
      { type: 'single', statementMd: 'Ruim', options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: true }], explanationMd: '' },
      { type: 'single', statementMd: '', options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }] },
      { type: 'essay', statementMd: 'Disserte', answerMd: 'x' },
    ],
  };

  it('devolve rascunhos válidos, marca origem e descarta o resto', async () => {
    completeMock.mockResolvedValueOnce('```json\n' + JSON.stringify(good) + '\n```');
    const res = await h.api('POST', '/ai/questions/generate', { theme: 'S3', count: 5, types: ['single', 'true_false'] });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { drafts: { type: string; tags: string[] }[]; dropped: number };
    expect(body.drafts.map((d) => d.type)).toEqual(['single', 'true_false']);
    expect(body.dropped).toBe(3);
    expect(body.drafts.every((d) => d.tags.includes('gerada-por-ia'))).toBe(true);
    // nada é gravado: só rascunho para revisar
    const count = await h.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM questions WHERE user_id = @P1', h.userId);
    expect(Number(count[0]!.n)).toBe(0);
  });

  it('o rascunho é aceito pela criação normal de questões', async () => {
    completeMock.mockResolvedValueOnce(JSON.stringify(good));
    const { drafts } = (await h.api('POST', '/ai/questions/generate', { theme: 'S3' })).json() as { drafts: unknown[] };
    const created = await h.api('POST', '/questions', drafts[0]);
    expect(created.statusCode).toBe(201);
  });

  it('sem nenhuma questão aproveitável responde erro', async () => {
    completeMock.mockResolvedValue('{"questions":[{"type":"single","statementMd":"x"}]}');
    expect((await h.api('POST', '/ai/questions/generate', { theme: 'S3' })).statusCode).toBe(502);
  });

  it('o texto da nota vai ao modelo como material, e nota de outra conta é 404', async () => {
    const note = (await h.api('POST', '/notes', { title: 'Guia', bodyMd: 'CONTEUDO-SECRETO-DA-NOTA' })).json() as { id: string };
    completeMock.mockResolvedValueOnce(JSON.stringify(good));
    expect((await h.api('POST', '/ai/questions/generate', { theme: 'S3', noteId: note.id })).statusCode).toBe(200);
    const userPrompt = completeMock.mock.calls[0]![2] as string;
    expect(userPrompt).toContain('<material');
    expect(userPrompt).toContain('CONTEUDO-SECRETO-DA-NOTA');

    completeMock.mockClear();
    expect((await b.api('POST', '/ai/questions/generate', { theme: 'S3', noteId: note.id })).statusCode).toBe(409);
    // b ainda sem chave: cadastra e tenta de novo (não pode ler a nota de h)
    await b.api('PUT', '/ai/settings', { ...settings, apiKey: 'chave-do-b-12345678' });
    expect((await b.api('POST', '/ai/questions/generate', { theme: 'S3', noteId: note.id })).statusCode).toBe(404);
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('valida a entrada', async () => {
    expect((await h.api('POST', '/ai/questions/generate', { theme: 'a' })).statusCode).toBe(400);
    expect((await h.api('POST', '/ai/questions/generate', { theme: 'S3', count: 50 })).statusCode).toBe(400);
  });
});

describe('cronograma com IA', () => {
  async function setup() {
    const exam = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const track = (await h.api('POST', '/tracks', { name: uniq('ia-plan') })).json() as { id: string };
    expect((await h.api('PATCH', `/tracks/${track.id}`, { examDate: exam })).statusCode).toBe(200);
    const topic = (await h.api('POST', '/topics', { trackId: track.id, name: 'Armazenamento' })).json() as { id: string };
    return { track, topic, exam };
  }
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  it('valida o que a IA devolve, mostra prévia e só grava ao aplicar', async () => {
    const { track, topic } = await setup();
    completeMock.mockResolvedValueOnce(
      JSON.stringify({
        items: [
          { date: day(2), kind: 'study', topicId: topic.id, title: 'Estudar S3', minutes: 60 },
          { date: day(3), kind: 'review', topicId: '00000000-0000-4000-8000-000000000000', title: 'Revisar (tema inventado)', minutes: 30 },
          { date: day(-5), kind: 'study', topicId: null, title: 'No passado', minutes: 30 },
          { date: day(200), kind: 'study', topicId: null, title: 'Depois da prova', minutes: 30 },
          { date: day(4), kind: 'xyz', topicId: null, title: 'Tipo inválido', minutes: 30 },
          { date: day(5), kind: 'study', topicId: null, title: 'Muito longo', minutes: 5000 },
        ],
      }),
    );
    const gen = await h.api('POST', `/tracks/${track.id}/ai/plan/generate`, { dailyMinutes: 120 });
    expect(gen.statusCode, gen.body).toBe(200);
    const { items, dropped } = gen.json() as { items: { title: string; topicId: string | null; date: string }[]; dropped: number };
    expect(items.map((i) => i.title)).toEqual(['Estudar S3', 'Revisar (tema inventado)']);
    expect(items[1]!.topicId).toBeNull(); // tema que não é da trilha vira sem tema
    expect(dropped).toBe(4);
    expect(((await h.api('GET', `/plan?trackId=${track.id}&from=${day(0)}&to=${day(30)}`)).json() as { items: unknown[] }).items).toHaveLength(0);

    const apply = await h.api('POST', `/tracks/${track.id}/ai/plan/apply`, { items });
    expect(apply.statusCode).toBe(200);
    expect(apply.json()).toEqual({ saved: 2 });
    const plan = (await h.api('GET', `/plan?trackId=${track.id}&from=${day(0)}&to=${day(30)}`)).json() as { items: { title: string }[] };
    expect(plan.items.map((i) => i.title)).toEqual(['Estudar S3', 'Revisar (tema inventado)']);
  });

  it('aplicar não aceita tema nem trilha de outra conta', async () => {
    const { track, topic } = await setup();
    const item = { date: day(2), kind: 'study', topicId: topic.id, title: 'Roubo', minutes: 30 };
    expect((await b.api('POST', `/tracks/${track.id}/ai/plan/apply`, { items: [item] })).statusCode).toBe(404);
    expect((await b.api('POST', `/tracks/${track.id}/ai/plan/generate`, { dailyMinutes: 60 })).statusCode).toBe(404);
  });

  it('exige data da prova', async () => {
    const track = (await h.api('POST', '/tracks', { name: uniq('ia-sem-prova') })).json() as { id: string };
    expect((await h.api('POST', `/tracks/${track.id}/ai/plan/generate`, { dailyMinutes: 60 })).statusCode).toBe(400);
  });
});

describe('remover a configuração', () => {
  it('apaga a chave', async () => {
    expect((await h.api('DELETE', '/ai/settings')).statusCode).toBe(204);
    expect((await h.api('GET', '/ai/settings')).json()).toMatchObject({ configured: false });
    const rows = await h.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM ai_settings WHERE user_id = @P1', h.userId);
    expect(Number(rows[0]!.n)).toBe(0);
  });
});
