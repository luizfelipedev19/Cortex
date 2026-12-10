import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CURRENT_TERMS_VERSION, authUserResponseSchema } from '@cortex/shared';
import { LoginThrottle } from '../src/modules/auth/service.js';
import { addUser, deleteTestUser, nextIp, setupHarness, testEmail, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
const created: string[] = [];

const STRONG = 'uma frase longa e segura 2026';

function register(body: Record<string, unknown>, ip = nextIp()) {
  return h.app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { acceptTerms: true, ...body }, remoteAddress: ip });
}
function login(email: string, password: string, ip = nextIp()) {
  return h.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password }, remoteAddress: ip });
}
const cookieOf = (res: { cookies: { name: string; value: string }[] }) => {
  const c = res.cookies.find((x) => x.name === 'cortex_session');
  return c ? `cortex_session=${encodeURIComponent(c.value)}` : undefined;
};

async function registerOk(email = testEmail('reg'), password = STRONG) {
  const res = await register({ email, displayName: 'Pessoa Teste', password });
  expect(res.statusCode).toBe(201);
  const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
  created.push(user.id);
  return { email, password, id: user.id };
}

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  for (const id of created) await deleteTestUser(h.prisma, id).catch(() => undefined);
  await h.close();
});

describe('POST /auth/register', () => {
  it('cria a conta (201), sem login automático e sem vazar o hash', async () => {
    const email = testEmail('reg');
    const res = await register({ email, displayName: '  Ana  ', password: STRONG });
    expect(res.statusCode).toBe(201);
    expect(res.cookies.find((c) => c.name === 'cortex_session')).toBeUndefined();
    const body = authUserResponseSchema.parse(res.json());
    expect(body.user).toMatchObject({ email, displayName: 'Ana' });
    expect(JSON.stringify(res.json())).not.toMatch(/hash|argon|password/i);
    created.push(body.user.id);
    // O hash guardado não é a senha.
    const row = await h.prisma.user.findUniqueOrThrow({ where: { id: body.user.id } });
    expect(row.passwordHash).not.toContain(STRONG);
    expect(row.passwordHash.startsWith('$argon2')).toBe(true);
  });

  it('depois do cadastro, o login funciona e /auth/me devolve a conta', async () => {
    const { email, password } = await registerOk();
    const res = await login(email, password);
    expect(res.statusCode).toBe(200);
    const me = await h.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      remoteAddress: nextIp(),
      headers: { cookie: cookieOf(res)! },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe(email);
  });

  it('e-mail é normalizado: caixa e espaços; o mesmo e-mail em outra caixa é 409', async () => {
    const { email } = await registerOk(testEmail('Mix'));
    const dup = await register({ email: `  ${email.toUpperCase()} `, displayName: 'x', password: STRONG });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe('email_taken');
  });

  it.each([
    ['e-mail inválido', { email: 'sem-arroba', displayName: 'x', password: STRONG }],
    ['sem nome', { email: 'a@b.co', password: STRONG }],
    ['nome vazio', { email: 'a@b.co', displayName: '   ', password: STRONG }],
    ['nome longo', { email: 'a@b.co', displayName: 'n'.repeat(81), password: STRONG }],
    ['senha curta', { email: 'a@b.co', displayName: 'x', password: 'curta1' }],
    ['senha comum', { email: 'a@b.co', displayName: 'x', password: 'password123' }],
    ['senha repetitiva', { email: 'a@b.co', displayName: 'x', password: 'aaaaaaaaaaaa' }],
    ['senha com o e-mail', { email: 'fulano.silva@b.co', displayName: 'x', password: 'fulano.silva-2026' }],
    ['senha enorme', { email: 'a@b.co', displayName: 'x', password: 'x1'.repeat(200) }],
    ['tipos errados', { email: 1, displayName: true, password: {} }],
  ])('400 e nada criado: %s', async (_l, body) => {
    const before = await h.prisma.user.count();
    const res = await register(body);
    expect(res.statusCode).toBe(400);
    expect(await h.prisma.user.count()).toBe(before);
  });

  it('não aceita campos extras que tentem definir id, hash ou versão de sessão', async () => {
    const email = testEmail('reg');
    const id = randomUUID();
    const res = await register({
      email,
      displayName: 'x',
      password: STRONG,
      id,
      passwordHash: 'x',
      sessionVersion: 99,
      isAdmin: true,
    });
    expect(res.statusCode).toBe(201);
    const row = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    created.push(row.id);
    expect(row.id).not.toBe(id);
    expect(row.sessionVersion).toBe(0);
    expect(row.passwordHash).not.toBe('x');
  });

  it('dois cadastros simultâneos com o mesmo e-mail: um 201 e o outro 409, nunca 5xx', async () => {
    const email = testEmail('race');
    const rs = await Promise.all(
      Array.from({ length: 4 }, () => register({ email, displayName: 'x', password: STRONG })),
    );
    const codes = rs.map((r) => r.statusCode).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.every((c) => c === 201 || c === 409)).toBe(true);
    const row = await h.prisma.user.findUnique({ where: { email } });
    if (row) created.push(row.id);
    expect(await h.prisma.user.count({ where: { email } })).toBe(1);
  });

  it('limite de cadastros por IP: o 6º em 1 hora vira 429', async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await register({ email: testEmail('rl'), displayName: 'x', password: STRONG }, ip);
      statuses.push(res.statusCode);
      if (res.statusCode === 201) {
        const row = await h.prisma.user.findFirst({ orderBy: { createdAt: 'desc' } });
        if (row) created.push(row.id);
      }
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });

  it('conta nova começa vazia: não enxerga nada de outras contas', async () => {
    await h.api('POST', '/tracks', { name: uniq('de-outra-conta') });
    const { email, password } = await registerOk();
    const res = await login(email, password);
    const cookie = cookieOf(res)!;
    for (const url of ['/tracks', '/notes', '/cards', '/questions', '/folders', '/exams', '/plan?from=2020-01-01&to=2030-01-01']) {
      const r = await h.app.inject({ method: 'GET', url: `/api/v1${url}`, remoteAddress: nextIp(), headers: { cookie } });
      expect(r.statusCode, url).toBe(200);
      const body = r.json() as { items?: unknown[]; total?: number };
      expect(body.items ?? [], url).toHaveLength(0);
    }
  });
});

describe('login: bloqueio por origem', () => {
  it('um IP que erra demais é barrado (429), mas o dono da conta entra de outro IP', async () => {
    const victim = await registerOk();
    const other = await registerOk();
    const attacker = '203.0.113.50';
    for (let i = 0; i < 5; i++) expect((await login(victim.email, 'senha-errada', attacker)).statusCode).toBe(401);
    // além do limite por IP, nem a senha certa passa dessa origem...
    expect((await login(victim.email, victim.password, attacker)).statusCode).toBe(429);
    // ...mas o dono, em outro IP, não é afetado pelo atacante.
    expect((await login(victim.email, victim.password, nextIp())).statusCode).toBe(200);
    expect((await login(other.email, other.password, nextIp())).statusCode).toBe(200);
  });

  it('mensagem igual para e-mail inexistente e senha errada (sem enumeração por login)', async () => {
    const u = await registerOk();
    const a = await login(u.email, 'senha-errada-12', nextIp());
    const b = await login(testEmail('fantasma'), 'senha-errada-12', nextIp());
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
  });
});

describe('POST /auth/password', () => {
  it('exige a senha atual, valida a nova e encerra as outras sessões', async () => {
    const u = await registerOk();
    const s1 = cookieOf(await login(u.email, u.password))!;
    const s2 = cookieOf(await login(u.email, u.password))!;
    const post = (cookie: string, body: unknown) =>
      h.app.inject({ method: 'POST', url: '/api/v1/auth/password', payload: body as object, remoteAddress: nextIp(), headers: { cookie } });

    expect((await post(s1, { currentPassword: 'errada-errada', newPassword: 'outra frase bem longa 77' })).statusCode).toBe(403);
    expect((await post(s1, { currentPassword: u.password, newPassword: 'curta' })).statusCode).toBe(400);

    const ok = await post(s1, { currentPassword: u.password, newPassword: 'outra frase bem longa 77' });
    expect(ok.statusCode).toBe(204);
    const fresh = cookieOf(ok)!;

    const me = (cookie: string) =>
      h.app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie } });
    expect((await me(s2)).statusCode).toBe(401); // outra sessão foi encerrada
    expect((await me(s1)).statusCode).toBe(401); // o cookie antigo também
    expect((await me(fresh)).statusCode).toBe(200); // a sessão que trocou continua
    expect((await login(u.email, u.password)).statusCode).toBe(401);
    expect((await login(u.email, 'outra frase bem longa 77')).statusCode).toBe(200);
  });

  it('sem login: 401', async () => {
    const res = await h.anon('POST', '/auth/password', { currentPassword: 'x', newPassword: 'y' });
    expect(res.statusCode).toBe(401);
  });
});

describe('PATCH /auth/me', () => {
  it('troca o nome sem senha; trocar o e-mail exige a senha atual e respeita unicidade', async () => {
    const a = await registerOk();
    const b = await registerOk();
    const cookie = cookieOf(await login(a.email, a.password))!;
    const patch = (body: unknown) =>
      h.app.inject({ method: 'PATCH', url: '/api/v1/auth/me', payload: body as object, remoteAddress: nextIp(), headers: { cookie } });

    const name = await patch({ displayName: 'Novo Nome' });
    expect(name.statusCode).toBe(200);
    expect(name.json().user.displayName).toBe('Novo Nome');

    expect((await patch({ email: testEmail('novo') })).statusCode).toBe(403);
    expect((await patch({ email: testEmail('novo'), currentPassword: 'errada-errada' })).statusCode).toBe(403);
    expect((await patch({ email: b.email, currentPassword: a.password })).statusCode).toBe(409);

    const novo = testEmail('novo');
    const ok = await patch({ email: novo, currentPassword: a.password });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.email).toBe(novo);
    expect((await login(novo, a.password)).statusCode).toBe(200);
    // trocar o e-mail encerra as demais sessões: o cookie antigo morre e o novo (da resposta) funciona
    const meWith = (c: string) =>
      h.app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie: c } });
    expect((await meWith(cookie)).statusCode).toBe(401);
    expect((await meWith(cookieOf(ok)!)).statusCode).toBe(200);
  });

  it('não dá para mudar o id nem o hash pelo perfil', async () => {
    const a = await registerOk();
    const cookie = cookieOf(await login(a.email, a.password))!;
    const res = await h.app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      payload: { displayName: 'ok', id: randomUUID(), passwordHash: 'x', sessionVersion: 50 },
      remoteAddress: nextIp(),
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const row = await h.prisma.user.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.sessionVersion).toBe(0);
    expect(row.passwordHash).not.toBe('x');
  });
});

describe('POST /auth/me/delete (excluir conta)', () => {
  it('exige a senha; apaga TODOS os dados da conta e não toca nos das outras', async () => {
    const keep = await addUser(h);
    const mine = await addUser(h);

    const seed = async (api: typeof keep.api) => {
      const t = (await api('POST', '/tracks', { name: uniq('t') })).json();
      const d = (await api('POST', `/tracks/${t.id}/domains`, { name: 'D', weightPercent: 100 })).json();
      const topic = (await api('POST', '/topics', { trackId: t.id, domainId: d.id, name: 'T' })).json();
      const f = (await api('POST', '/folders', { name: 'F' })).json();
      const sub = (await api('POST', '/folders', { name: 'Sub', parentId: f.id })).json();
      const n = (await api('POST', '/notes', { title: uniq('n'), bodyMd: 'x', topicIds: [topic.id], tags: ['alfa'], folderId: sub.id })).json();
      await api('POST', '/cards', { type: 'basic', frontMd: 'f', backMd: 'b', topicId: topic.id, noteId: n.id, tags: ['alfa'] });
      const q = (await api('POST', '/questions', {
        type: 'single', statementMd: uniq('q'), topicId: topic.id, tags: ['alfa'],
        options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }],
      })).json();
      await api('POST', `/questions/${q.id}/attempts`, {
        attemptId: randomUUID(), version: q.version, selectedOptionIds: [q.options[1].id], responseMs: 100,
      });
      await api('POST', '/study-sessions', {
        id: randomUUID(), trackId: t.id, topicId: topic.id, startedAt: new Date(Date.now() - 3600_000).toISOString(), durationS: 600,
      });
      await api('PATCH', `/tracks/${t.id}`, { examDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
      await api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
      await api('PATCH', '/settings', { dailyNewLimit: 7 });
      await api('POST', '/achievements/check');
    };
    await seed(keep.api);
    await seed(mine.api);

    const tables = [
      'tracks', 'domains', 'topics', 'notes', 'folders', 'note_topics', 'tags', 'note_tags', 'card_tags', 'cards',
      'review_items', 'question_options', 'question_tags', 'question_attempts', 'questions', 'study_sessions', 'settings',
      'plan_items', 'achievements',
    ];
    const count = async (id: string) => {
      const out: Record<string, number> = {};
      for (const t of tables) {
        const [r] = await h.prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = @P1`, id);
        out[t] = Number(r!.n);
      }
      return out;
    };
    const keepBefore = await count(keep.id);
    expect((await count(mine.id)).notes).toBeGreaterThan(0);

    const del = (password: string, user: typeof mine) =>
      h.app.inject({ method: 'POST', url: '/api/v1/auth/me/delete', payload: { password }, remoteAddress: nextIp(), headers: { cookie: user.cookie } });

    expect((await del('errada-errada', mine)).statusCode).toBe(403);
    expect((await count(mine.id)).notes).toBeGreaterThan(0); // nada apagado com senha errada

    const ok = await del(mine.password, mine);
    expect(ok.statusCode).toBe(204);

    const after = await count(mine.id);
    for (const t of tables) expect(after[t], `tabela ${t}`).toBe(0);
    expect(await h.prisma.user.count({ where: { id: mine.id } })).toBe(0);
    expect(await count(keep.id)).toEqual(keepBefore); // a outra conta ficou intacta
    expect((await login(mine.email, mine.password)).statusCode).toBe(401);
    // a sessão antiga não abre mais nada
    expect((await mine.api('GET', '/tracks')).statusCode).toBe(401);
    created.push(keep.id);
  });

  it('sem login: 401', async () => {
    const res = await h.anon('POST', '/auth/me/delete', { password: 'x' });
    expect(res.statusCode).toBe(401);
  });
});

describe('LoginThrottle', () => {
  it('bloqueia ao atingir o máximo e libera depois da janela', () => {
    const th = new LoginThrottle(3, 1000);
    for (let i = 0; i < 3; i++) th.fail('k', 0);
    expect(th.blocked('k', 500)).toBe(true);
    expect(th.blocked('k', 1500)).toBe(false);
  });

  it('chaves são independentes e reset limpa só a chave', () => {
    const th = new LoginThrottle(2, 1000);
    th.fail('a', 0);
    th.fail('a', 0);
    th.fail('b', 0);
    expect(th.blocked('a', 1)).toBe(true);
    expect(th.blocked('b', 1)).toBe(false);
    th.reset('a');
    expect(th.blocked('a', 2)).toBe(false);
  });

  it('a janela começa na primeira falha (falhas antigas não somam com as novas)', () => {
    const th = new LoginThrottle(2, 1000);
    th.fail('k', 0);
    th.fail('k', 2000);
    expect(th.blocked('k', 2001)).toBe(false);
  });
});

describe('aceite dos Termos e da Política (LGPD)', () => {
  it('cadastro sem aceite é recusado', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: testEmail('semaceite'), displayName: 'Sem Aceite', password: STRONG },
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(400);
    const res2 = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: testEmail('falso'), displayName: 'Falso', password: STRONG, acceptTerms: false },
      remoteAddress: nextIp(),
    });
    expect(res2.statusCode).toBe(400);
  });

  it('guarda quando e qual versão foi aceita, e a conta já nasce com o aceite em dia', async () => {
    const { email } = await registerOk(testEmail('aceite'));
    const rows = await h.prisma.$queryRawUnsafe<{ terms_accepted_at: Date | null; terms_version: string | null }[]>(
      'SELECT terms_accepted_at, terms_version FROM users WHERE email = @P1',
      email,
    );
    expect(rows[0]!.terms_version).toBe(CURRENT_TERMS_VERSION);
    expect(rows[0]!.terms_accepted_at).toBeInstanceOf(Date);
  });

  it('conta antiga (sem aceite) vê termsAccepted=false e passa a true ao aceitar', async () => {
    const u = await addUser(h); // criada direto no banco, sem aceite
    const me = async () => ((await u.api('GET', '/auth/me')).json() as { user: { termsAccepted: boolean } }).user.termsAccepted;
    expect(await me()).toBe(false);
    expect((await u.api('POST', '/auth/accept-terms')).statusCode).toBe(204);
    expect(await me()).toBe(true);
    expect((await h.anon('POST', '/auth/accept-terms')).statusCode).toBe(401);
    await deleteTestUser(h.prisma, u.id);
  });
});
