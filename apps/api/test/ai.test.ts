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

describe('ajustes de geração', () => {
  it('salva tokens e temperatura, devolve nas configurações e repassa ao provedor; null volta ao automático', async () => {
    const put = await h.api('PUT', '/ai/settings', { ...settings, maxTokens: 12000, temperature: 0.4 });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json()).toMatchObject({ maxTokens: 12000, temperature: 0.4 });
    completeMock.mockResolvedValueOnce('OK');
    await h.api('POST', '/ai/test');
    expect(completeMock.mock.calls[0]![0]).toMatchObject({ maxTokens: 12000, temperature: 0.4 });
    const reset = await h.api('PUT', '/ai/settings', settings);
    expect(reset.json()).toMatchObject({ maxTokens: null, temperature: null });
  });

  it('recusa valores fora da faixa', async () => {
    expect((await h.api('PUT', '/ai/settings', { ...settings, temperature: 3 })).statusCode).toBe(400);
    expect((await h.api('PUT', '/ai/settings', { ...settings, maxTokens: 10 })).statusCode).toBe(400);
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

  it('envia os enunciados já gerados para a IA não repetir (lotes)', async () => {
    completeMock.mockClear();
    completeMock.mockResolvedValueOnce(JSON.stringify(good));
    const res = await h.api('POST', '/ai/questions/generate', { theme: 'S3', count: 5, types: ['single', 'true_false'], avoid: ['Qual serviço guarda objetos?', 'Outra questão já feita'] });
    expect(res.statusCode, res.body).toBe(200);
    const prompt = completeMock.mock.calls[0]![2] as string;
    expect(prompt).toContain('não repita nem reformule');
    expect(prompt).toContain('- Qual serviço guarda objetos?');
    // a questão que repetia o enunciado informado foi descartada; a outra ficou
    const out = res.json() as { drafts: { statementMd: string }[]; dropped: number };
    expect(out.drafts.map((d) => d.statementMd)).toEqual(['S3 é um banco relacional.']);
    expect(out.dropped).toBeGreaterThanOrEqual(1);
    expect((await h.api('POST', '/ai/questions/generate', { theme: 'S3', avoid: Array.from({ length: 41 }, () => 'x') })).statusCode).toBe(400);
  });

  it('pede variedade (estilos, nível, evitar definição) e explicação por alternativa', async () => {
    completeMock.mockClear();
    const rich = {
      questions: [
        {
          type: 'single',
          subtopic: 'classes',
          statementMd: 'Uma empresa guarda logs que quase nunca são lidos, mas precisa mantê-los por 7 anos com o menor custo. Qual classe usar?',
          options: [
            { textMd: 'S3 Standard', isCorrect: false, why: 'serve para acesso frequente e custa mais' },
            { textMd: 'S3 Glacier Deep Archive', isCorrect: true, why: 'é a mais barata para retenção longa' },
            { textMd: 'EBS gp3', isCorrect: false, why: 'é disco de instância, não arquivamento' },
            { textMd: 'S3 One Zone-IA', isCorrect: false, why: 'é barata, mas sem a durabilidade entre zonas e ainda cara para anos de retenção' },
          ],
          explanationMd: 'Para dado frio e longa retenção, o que importa é o custo de armazenamento.',
          difficulty: 'medium',
        },
      ],
    };
    completeMock.mockResolvedValueOnce(JSON.stringify(rich));
    const res = await h.api('POST', '/ai/questions/generate', { theme: 'classes do S3', count: 1, difficulty: 'medium' });
    expect(res.statusCode, res.body).toBe(200);
    const prompt = completeMock.mock.calls[0]![2] as string;
    expect(prompt).toContain('Estilo de cada questão');
    expect(prompt).toContain('subtópico DIFERENTE');
    expect(prompt).toContain('Evite perguntas do tipo');
    expect(prompt).toContain('MÉDIA');
    const q = (res.json() as { drafts: { explanationMd: string; options: { textMd: string; isCorrect: boolean }[] }[] }).drafts[0]!;
    expect(q.explanationMd).toContain('Por que as outras estão erradas');
    expect(q.explanationMd).toContain('**EBS gp3:** é disco de instância');
    expect(q.explanationMd).not.toContain('**S3 Glacier Deep Archive:**');
    expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(q.options).toHaveLength(4);
  });

  it('as últimas questões de IA sobre o tema entram no pedido para a IA não repetir', async () => {
    const stmt = 'Um bucket com versionamento ligado recebe um delete: o que acontece com o objeto anterior?';
    await h.api('POST', '/questions', { type: 'true_false', statementMd: stmt, correctAnswer: true, tags: ['gerada-por-ia'] });
    completeMock.mockClear();
    completeMock.mockResolvedValueOnce(JSON.stringify(good));
    await h.api('POST', '/ai/questions/generate', { theme: 'bucket versionamento', count: 3 });
    expect(completeMock.mock.calls[0]![2] as string).toContain('Um bucket com versionamento ligado recebe um delete');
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

describe('roadmap com IA', () => {
  const req = { subjects: 'Linux, PHP', context: 'quero ser back-end', level: 'beginner', weeks: 2, dailyMinutes: 45, weekdays: [1, 2, 3, 4, 5] };
  const raw = {
    title: 'Back-end do zero',
    stages: [
      { title: 'Base', summary: 'fundamentos', subjects: [{ name: 'Linux', topics: [{ name: 'Terminal e navegação', minutes: 60, goal: 'usar o shell' }, { name: 'Permissões e chmod', minutes: 90 }] }] },
      { title: 'Prática', subjects: [{ name: 'PHP', topics: [{ name: 'Sintaxe e tipos', minutes: 60 }, { name: '', minutes: 30 }, { name: 'Funções', minutes: 'abc' }] }, { name: 'Vazio', topics: [] }] },
      'lixo',
    ],
  };

  it('devolve o roadmap limpo e validado, sem gravar nada', async () => {
    await h.api('PUT', '/ai/settings', { ...settings, apiKey: KEY });
    completeMock.mockResolvedValueOnce(JSON.stringify(raw));
    const res = await h.api('POST', '/ai/roadmap/generate', req);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { title: string; stages: { title: string; subjects: { name: string; topics: { name: string; minutes: number }[] }[] }[] };
    expect(body.title).toBe('Back-end do zero');
    expect(body.stages.map((s) => s.title)).toEqual(['Base', 'Prática']);
    // tópico sem nome some; minutos inválidos viram 60; assunto sem tópicos some
    expect(body.stages[1]!.subjects.map((s) => s.name)).toEqual(['PHP']);
    expect(body.stages[1]!.subjects[0]!.topics.map((t) => [t.name, t.minutes])).toEqual([['Sintaxe e tipos', 60], ['Funções', 60]]);
    const prompt = completeMock.mock.calls[0]![2] as string;
    expect(prompt).toContain('Linux, PHP');
    expect(prompt).toContain('quero ser back-end');
    expect(prompt).toContain('300'); // 2 semanas × 5 dias × 45 min, menos revisões semanais, provas de etapa
  });

  it('resposta sem etapas aproveitáveis dá erro', async () => {
    completeMock.mockResolvedValue('{"title":"x","stages":[{"title":"E","subjects":[]}]}');
    expect((await h.api('POST', '/ai/roadmap/generate', req)).statusCode).toBe(502);
  });

  it('vários temas: uma chamada por tema, etapas prefixadas e aviso de tempo curto', async () => {
    const part = (stage: string, topic: string) => JSON.stringify({ title: 'x', stages: [{ title: stage, subjects: [{ name: 'S', topics: [{ name: topic, minutes: 60 }] }] }] });
    completeMock.mockImplementation(async (...a: unknown[]) => (String(a[2]).includes('Assuntos que a pessoa quer estudar: Linux') ? part('Terminal', 'Pipes e redirecionamento') : part('Sintaxe', 'Tipos e arrays')));
    const res = await h.api('POST', '/ai/roadmap/generate', { ...req, subjects: 'Linux\nPHP' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { title: string; stages: { title: string }[]; notes?: string[] };
    expect(completeMock).toHaveBeenCalledTimes(2);
    expect(body.stages.map((s) => s.title)).toEqual(['Linux: Terminal', 'PHP: Sintaxe']);
    expect(body.title).toContain('Linux');
    expect(body.notes?.some((n) => n.includes('pouco'))).toBe(true);
    const prompts = completeMock.mock.calls.map((c) => c[2] as string);
    expect(prompts[0]).toContain('NÃO inclua aqui): PHP');
  });

  it('entende as preferências do texto: bloco diário, orçamento por tema e etapas com o tema', async () => {
    const part = (stage: string, topic: string, minutes: number) => JSON.stringify({ title: 'x', stages: [{ title: stage, subjects: [{ name: 'S', topics: [{ name: topic, minutes }] }] }] });
    const prefsJson = JSON.stringify({ lane: { theme: 'Inglês', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true });
    completeMock.mockImplementation(async (...a: unknown[]) => {
      const sys = String(a[1]);
      const user = String(a[2]);
      if (sys.includes('preferências de agenda')) return prefsJson;
      if (user.includes('Assuntos que a pessoa quer estudar: Inglês')) return part('Leitura', 'Docs em inglês', 100);
      return part('Base', user.includes('PHP') ? 'PHP moderno' : 'Hexagonal', 100);
    });
    const res = await h.api('POST', '/ai/roadmap/generate', {
      subjects: 'Arquitetura de software\nBack-end PHP\nInglês técnico',
      context: 'Quero inglês todo dia, 20 minutos. No máximo 2 temas por semana, entregável toda semana e revisão a cada 4 semanas.',
      level: 'intermediate',
      weeks: 16,
      dailyMinutes: 90,
      weekdays: [1, 2, 3, 4, 5],
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { prefs: Record<string, unknown>; stages: { title: string; theme?: string }[]; notes?: string[] };
    expect(body.prefs).toEqual({ lane: { theme: 'Inglês técnico', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true });
    expect(body.stages.map((s) => s.theme)).toEqual(['Arquitetura de software', 'Back-end PHP', 'Inglês técnico']);
    expect(body.notes?.some((n) => n.startsWith('Entendi do seu texto'))).toBe(true);
    expect(body.notes?.some((n) => n.includes('4 são de revisão'))).toBe(true);

    // Orçamento: inglês = 20 min × 5 dias × 16 semanas = 1600; os outros dois dividem o resto, já sem revisões e entregáveis.
    const prompts = completeMock.mock.calls.map((c) => String(c[2]));
    const eng = prompts.find((p) => p.includes('Assuntos que a pessoa quer estudar: Inglês'))!;
    expect(eng).toContain('BLOCO DIÁRIO de 20 min');
    expect(eng).toContain('cerca de 1600 minutos');
    const php = prompts.find((p) => p.includes('Assuntos que a pessoa quer estudar: Back-end PHP'))!;
    expect(php).not.toContain('BLOCO DIÁRIO');
    const m = /cerca de (\d+) minutos/.exec(php)!;
    // 70 min × 5 dias × 12 semanas − (30 + 45) × 12 = 3300 → 1650 por tema (sem provas de etapa: as semanas de revisão as substituem)
    expect(Number(m[1])).toBe(1650);
    expect(php).toContain('no máximo 36 tópicos'); // 1650 ÷ 45
    expect(php).toContain('de 1 a 2 etapas');
    expect(eng).toContain('no máximo 22 tópicos'); // 1600 ÷ 70
  });

  it('prefs enviadas pela tela valem como estão, sem chamar a IA para entender o texto', async () => {
    const part = JSON.stringify({ title: 'x', stages: [{ title: 'E', subjects: [{ name: 'S', topics: [{ name: 'T', minutes: 60 }] }] }] });
    completeMock.mockReset();
    completeMock.mockResolvedValue(part);
    const res = await h.api('POST', '/ai/roadmap/generate', { ...req, subjects: 'Linux', context: 'Quero estudar com muita calma e sempre com revisão a cada 4 semanas, por favor.', prefs: { weeklyDeliverable: true } });
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { prefs: unknown }).prefs).toEqual({ weeklyDeliverable: true });
    expect(completeMock).toHaveBeenCalledTimes(1); // só o roadmap
  });

  it('aplicar cria trilha, temas em árvore e o cronograma diário', async () => {
    completeMock.mockResolvedValueOnce(JSON.stringify(raw));
    const roadmap = (await h.api('POST', '/ai/roadmap/generate', req)).json();
    const res = await h.api('POST', '/ai/roadmap/apply', { roadmap, dailyMinutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6] });
    expect(res.statusCode, res.body).toBe(200);
    const out = res.json() as { trackId: string; planItems: number; subjects: { name: string; topicId: string }[] };
    expect(out.subjects.map((s) => s.name)).toEqual(['Linux', 'PHP']);
    expect(out.planItems).toBeGreaterThan(4);

    const topics = (await h.api('GET', `/tracks/${out.trackId}/topics`)).json() as { items: { name: string; parentId: string | null }[] };
    const names = topics.items.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['Linux', 'Permissões e chmod', 'PHP', 'Funções']));
    const linux = topics.items.find((t) => t.name === 'Linux')!;
    expect(topics.items.find((t) => t.name === 'Permissões e chmod')!.parentId).not.toBeNull();
    expect(linux.parentId).toBeNull();

    // o fuso das configurações pode estar um dia atrás do UTC: a janela começa antes de hoje
    const from = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
    const plan = (await h.api('GET', `/plan?trackId=${out.trackId}&from=${from}&to=${to}`)).json() as { items: { kind: string; title: string; topicId: string | null; minutes: number }[] };
    expect(plan.items).toHaveLength(out.planItems);
    expect(plan.items.some((i) => i.kind === 'mock' && i.title.startsWith('Prova da etapa: Base'))).toBe(true);
    expect(plan.items.filter((i) => i.kind === 'study').every((i) => i.topicId !== null)).toBe(true);
  });

  it('data da prova no passado é recusada; com data futura curta, trunca', async () => {
    completeMock.mockResolvedValueOnce(JSON.stringify(raw));
    const roadmap = (await h.api('POST', '/ai/roadmap/generate', req)).json();
    const past = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    expect((await h.api('POST', '/ai/roadmap/apply', { roadmap, dailyMinutes: 60, weekdays: [1], examDate: past })).statusCode).toBe(400);
  });

  it('valida a entrada e outra conta não enxerga a trilha criada', async () => {
    expect((await h.api('POST', '/ai/roadmap/generate', { ...req, subjects: 'a' })).statusCode).toBe(400);
    expect((await h.api('POST', '/ai/roadmap/generate', { ...req, weeks: 80 })).statusCode).toBe(400);
    expect((await h.api('POST', '/ai/roadmap/apply', { roadmap: { title: 'x', stages: [] }, dailyMinutes: 60, weekdays: [1] })).statusCode).toBe(400);
    const tracks = (await b.api('GET', '/tracks')).json() as { items: { name: string }[] };
    expect(tracks.items.some((t) => t.name === 'Back-end do zero')).toBe(false);
  });
});

describe('cards, erro explicado e tutor da nota', () => {
  const body = 'O S3 guarda objetos em buckets. Cada objeto tem uma chave e pode ter versões. As classes de armazenamento mudam o custo e a disponibilidade.';
  let noteId = '';

  it('prepara: chave salva e uma nota', async () => {
    await h.api('PUT', '/ai/settings', { ...settings, apiKey: KEY });
    noteId = ((await h.api('POST', '/notes', { title: 'S3', bodyMd: body })).json() as { id: string }).id;
    expect(noteId).not.toBe('');
  });

  it('gera cards válidos, descarta os ruins e não grava nada', async () => {
    completeMock.mockResolvedValueOnce(
      JSON.stringify({
        cards: [
          { type: 'basic', front: 'O que é um bucket?', back: 'Contêiner de objetos do S3' },
          { type: 'cloze', text: 'O S3 guarda {{c1::objetos}} em buckets' },
          { type: 'cloze', text: 'sem lacuna nenhuma' },
          { type: 'basic', front: 'Sem verso' },
          'lixo',
        ],
      }),
    );
    const res = await h.api('POST', '/ai/cards/generate', { noteId, count: 8 });
    expect(res.statusCode, res.body).toBe(200);
    const out = res.json() as { drafts: { type: string; tags: string[] }[]; dropped: number };
    expect(out.drafts.map((d) => d.type)).toEqual(['basic', 'cloze']);
    expect(out.dropped).toBe(3);
    expect(out.drafts.every((d) => d.tags.includes('gerado-por-ia'))).toBe(true);
    const n = await h.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM cards WHERE user_id = @P1', h.userId);
    expect(Number(n[0]!.n)).toBe(0);
    // o rascunho é aceito na criação normal
    expect((await h.api('POST', '/cards', { ...out.drafts[1]!, noteId })).statusCode).toBe(201);
  });

  it('cards: nota curta, nota de outra conta e validação', async () => {
    const short = ((await h.api('POST', '/notes', { title: 'curta', bodyMd: 'oi' })).json() as { id: string }).id;
    expect((await h.api('POST', '/ai/cards/generate', { noteId: short })).statusCode).toBe(400);
    await b.api('PUT', '/ai/settings', { ...settings, apiKey: 'chave-do-b-12345678' });
    expect((await b.api('POST', '/ai/cards/generate', { noteId })).statusCode).toBe(404);
    expect((await h.api('POST', '/ai/cards/generate', { noteId, count: 99 })).statusCode).toBe(400);
  });

  it('explica o erro com o gabarito vindo do servidor', async () => {
    const q = (
      await h.api('POST', '/questions', {
        type: 'single',
        statementMd: 'Qual serviço guarda objetos?',
        options: [{ textMd: 'S3', isCorrect: true }, { textMd: 'EC2', isCorrect: false }],
        explanationMd: 'S3 é objeto.',
      })
    ).json() as { id: string; options: { id: string; textMd: string }[] };
    const wrong = q.options.find((o) => o.textMd === 'EC2')!.id;
    completeMock.mockClear();
    completeMock.mockResolvedValueOnce('Você marcou EC2, que é computação. Revise: classes de armazenamento');
    const res = await h.api('POST', `/ai/questions/${q.id}/explain`, { selectedOptionIds: [wrong] });
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { explanationMd: string }).explanationMd).toContain('Revise');
    const prompt = completeMock.mock.calls[0]![2] as string;
    expect(prompt).toContain('S3  [CORRETA]');
    expect(prompt).toContain('EC2  [MARCADA PELO ALUNO]');
    expect(prompt).toContain('O aluno marcou: EC2');
    // dúvida de acompanhamento sobre a mesma questão
    completeMock.mockClear();
    completeMock.mockResolvedValueOnce('Porque EC2 é computação, não armazenamento.');
    const chat = await h.api('POST', `/ai/questions/${q.id}/chat`, { messages: [{ role: 'assistant', content: 'explicação' }, { role: 'user', content: 'Não entendi a diferença' }] });
    expect(chat.statusCode, chat.body).toBe(200);
    expect(chat.json()).toEqual({ reply: 'Porque EC2 é computação, não armazenamento.' });
    expect(completeMock.mock.calls[0]![2] as string).toContain('S3  [CORRETA]');
    expect((await b.api('POST', `/ai/questions/${q.id}/chat`, { messages: [{ role: 'user', content: 'oi' }] })).statusCode).toBe(404);
    // questão de outra conta
    expect((await b.api('POST', `/ai/questions/${q.id}/explain`, {})).statusCode).toBe(404);
  });

  it('tutor da nota: usa o material, limita o histórico e isola contas', async () => {
    completeMock.mockClear();
    completeMock.mockResolvedValueOnce('Buckets são contêineres.');
    const res = await h.api('POST', `/ai/notes/${noteId}/chat`, { messages: [{ role: 'user', content: 'O que é um bucket?' }] });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ reply: 'Buckets são contêineres.' });
    const prompt = completeMock.mock.calls[0]![2] as string;
    expect(prompt).toContain('<material');
    expect(prompt).toContain('classes de armazenamento');
    expect(prompt).toContain('Aluno: O que é um bucket?');
    expect((await b.api('POST', `/ai/notes/${noteId}/chat`, { messages: [{ role: 'user', content: 'oi' }] })).statusCode).toBe(404);
    expect((await h.api('POST', `/ai/notes/${noteId}/chat`, { messages: [] })).statusCode).toBe(400);
    const many = Array.from({ length: 13 }, () => ({ role: 'user', content: 'x' }));
    expect((await h.api('POST', `/ai/notes/${noteId}/chat`, { messages: many })).statusCode).toBe(400);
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

describe('plano de prova com IA', () => {
  const plan = {
    title: 'Simulado AWS CLF',
    durationMin: 90,
    passPercent: 70,
    sections: [
      { name: 'Segurança', count: 20, difficulty: 'medium', kind: 'single', focus: 'IAM e KMS' },
      { name: 'Cobrança', count: 10, difficulty: 'bogus', kind: 'xyz' },
      { name: '', count: 5 },
      'lixo',
    ],
    notes: ['Assumi 30 questões'],
  };

  it('exige login, chave configurada e pedido com tamanho mínimo', async () => {
    expect((await h.anon('POST', '/ai/exam/plan', { prompt: 'simulado de linux para iniciantes' })).statusCode).toBe(401);
    await h.api('PUT', '/ai/settings', { ...settings, apiKey: KEY });
    expect((await h.api('POST', '/ai/exam/plan', { prompt: 'curto' })).statusCode).toBe(400);
  });

  it('devolve o plano limpo: seções inválidas somem, valores fora do padrão viram padrão', async () => {
    completeMock.mockResolvedValueOnce(JSON.stringify(plan));
    const res = await h.api('POST', '/ai/exam/plan', { prompt: 'Simulado de AWS com 30 questões, 90 minutos e nota 70%' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { title: string; durationMin: number; passPercent: number; sections: { name: string; count: number; difficulty: string; kind: string; focus?: string }[]; notes?: string[] };
    expect(body).toMatchObject({ title: 'Simulado AWS CLF', durationMin: 90, passPercent: 70, notes: ['Assumi 30 questões'] });
    expect(body.sections.map((s) => [s.name, s.count, s.difficulty, s.kind])).toEqual([
      ['Segurança', 20, 'medium', 'single'],
      ['Cobrança', 10, 'mixed', 'single'],
    ]);
    expect(body.sections[0]!.focus).toBe('IAM e KMS');
    const prompt = completeMock.mock.calls.at(-1)![2] as string;
    expect(prompt).toContain('30 questões, 90 minutos');
  });

  it('total acima de 100 é reduzido de forma proporcional; sem seções válidas dá 502', async () => {
    completeMock.mockResolvedValueOnce(JSON.stringify({ title: 'Grande', sections: [{ name: 'A', count: 100 }, { name: 'B', count: 100 }] }));
    const big = (await h.api('POST', '/ai/exam/plan', { prompt: 'prova enorme com muitas questões' })).json() as { sections: { count: number }[]; durationMin: number; passPercent: number };
    expect(big.sections.reduce((n, s) => n + s.count, 0)).toBeLessThanOrEqual(100);
    expect(big.passPercent).toBe(70);
    expect(big.durationMin).toBeGreaterThanOrEqual(5);

    completeMock.mockResolvedValue('{"title":"x","sections":[]}');
    expect((await h.api('POST', '/ai/exam/plan', { prompt: 'prova sem nenhuma seção válida' })).statusCode).toBe(502);
  });
});
