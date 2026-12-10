import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { Mailer, MailMessage } from '../src/lib/mailer.js';
import { createPrisma } from '../src/plugins/db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { config, deleteTestUser, nextIp, testEmail, testPassword } from './helpers/session.js';

let app: FastifyInstance;
let prisma: PrismaClient;
const sent: MailMessage[] = [];
const created: string[] = [];

const mailer: Mailer = { send: async (m) => void sent.push(m) };

const post = (url: string, payload?: unknown, cookie?: string) =>
  app.inject({
    method: 'POST',
    url: `/api/v1${url}`,
    payload: payload as Record<string, unknown> | undefined,
    remoteAddress: nextIp(),
    headers: cookie ? { cookie } : {},
  });

/** O envio roda em segundo plano: espera o e-mail chegar ao mailer de teste. */
async function nextMail(to: string, subjectPart: string): Promise<MailMessage> {
  for (let i = 0; i < 100; i++) {
    const m = [...sent].reverse().find((x) => x.to === to && x.subject.includes(subjectPart));
    if (m) return m;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`e-mail "${subjectPart}" para ${to} não chegou`);
}
const tokenOf = (m: MailMessage) => /token=([A-Za-z0-9_-]+)/.exec(m.text)![1]!;

async function signUp(): Promise<{ id: string; email: string; password: string }> {
  const email = testEmail('em');
  const password = testPassword();
  const res = await post('/auth/register', { email, displayName: 'Teste', password, acceptTerms: true });
  expect(res.statusCode).toBe(201);
  const id = (res.json() as { user: { id: string } }).user.id;
  created.push(id);
  return { id, email, password };
}

async function login(email: string, password: string): Promise<string> {
  const res = await post('/auth/login', { email, password });
  expect(res.statusCode).toBe(200);
  const c = res.cookies.find((x) => x.name === 'cortex_session')!;
  return `cortex_session=${encodeURIComponent(c.value)}`;
}

beforeAll(async () => {
  prisma = createPrisma(config);
  app = await buildApp(config, { prisma: createPrisma(config), mailer });
  await app.ready();
});

afterAll(async () => {
  for (const id of created) await deleteTestUser(prisma, id);
  await app.close();
  await prisma.$disconnect();
});

describe('confirmação de e-mail', () => {
  it('cadastro novo começa não confirmado, recebe link e confirma uma única vez', async () => {
    const u = await signUp();
    const cookie = await login(u.email, u.password);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie } });
    expect((me.json() as { user: { emailVerified: boolean } }).user.emailVerified).toBe(false);

    const token = tokenOf(await nextMail(u.email, 'Confirme'));
    expect((await post('/auth/verify-email', { token })).statusCode).toBe(204);
    const after = await app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie } });
    expect((after.json() as { user: { emailVerified: boolean } }).user.emailVerified).toBe(true);

    // uso único
    expect((await post('/auth/verify-email', { token })).statusCode).toBe(400);
  });

  it('o banco guarda só o hash do link', async () => {
    const u = await signUp();
    const token = tokenOf(await nextMail(u.email, 'Confirme'));
    const hash = createHash('sha256').update(token).digest('hex');
    const rows = await prisma.$queryRawUnsafe<{ token_hash: string }[]>(
      'SELECT token_hash FROM email_tokens WHERE user_id = @P1',
      u.id,
    );
    expect(rows.map((r) => r.token_hash)).toEqual([hash]);
  });

  it('link inventado ou malformado é recusado do mesmo jeito', async () => {
    expect((await post('/auth/verify-email', { token: 'a'.repeat(43) })).statusCode).toBe(400);
    expect((await post('/auth/verify-email', { token: 'curto' })).statusCode).toBe(400);
  });

  it('trocar o e-mail invalida o link do endereço antigo', async () => {
    const u = await signUp();
    const old = tokenOf(await nextMail(u.email, 'Confirme'));
    const cookie = await login(u.email, u.password);
    const novo = testEmail('em-novo');
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      remoteAddress: nextIp(),
      headers: { cookie },
      payload: { email: novo, currentPassword: u.password },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { user: { emailVerified: boolean } }).user.emailVerified).toBe(false);
    // o link antigo já foi trocado por um novo (um por tipo) e era de outro endereço
    expect((await post('/auth/verify-email', { token: old })).statusCode).toBe(400);
    const fresh = tokenOf(await nextMail(novo, 'Confirme'));
    expect((await post('/auth/verify-email', { token: fresh })).statusCode).toBe(204);
  });

  it('reenvio exige login', async () => {
    expect((await post('/auth/resend-verification')).statusCode).toBe(401);
  });
});

describe('esqueci a senha', () => {
  it('redefine com o link, encerra sessões antigas e o link não vale de novo', async () => {
    const u = await signUp();
    const oldCookie = await login(u.email, u.password);

    expect((await post('/auth/forgot-password', { email: u.email })).statusCode).toBe(204);
    const token = tokenOf(await nextMail(u.email, 'Redefinir'));

    const next = testPassword();
    expect((await post('/auth/reset-password', { token, password: next })).statusCode).toBe(204);

    // sessão antiga cai, senha antiga não entra, a nova entra
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie: oldCookie } });
    expect(me.statusCode).toBe(401);
    expect((await post('/auth/login', { email: u.email, password: u.password })).statusCode).toBe(401);
    expect((await post('/auth/login', { email: u.email, password: next })).statusCode).toBe(200);

    expect((await post('/auth/reset-password', { token, password: testPassword() })).statusCode).toBe(400);
  });

  it('responde igual para e-mail sem conta (não revela cadastro) e não envia nada', async () => {
    const ghost = testEmail('fantasma');
    const before = sent.length;
    const res = await post('/auth/forgot-password', { email: ghost });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    await new Promise((r) => setTimeout(r, 300));
    expect(sent.length).toBe(before);
  });

  it('recusa senha fraca sem gastar o link', async () => {
    const u = await signUp();
    await post('/auth/forgot-password', { email: u.email });
    const token = tokenOf(await nextMail(u.email, 'Redefinir'));
    expect((await post('/auth/reset-password', { token, password: '12345' })).statusCode).toBe(400);
    expect((await post('/auth/reset-password', { token, password: testPassword() })).statusCode).toBe(204);
  });

  it('segundo pedido logo em seguida não gera outro e-mail (intervalo mínimo)', async () => {
    const u = await signUp();
    await post('/auth/forgot-password', { email: u.email });
    await nextMail(u.email, 'Redefinir');
    const count = () => sent.filter((m) => m.to === u.email && m.subject.includes('Redefinir')).length;
    const n = count();
    await post('/auth/forgot-password', { email: u.email });
    await new Promise((r) => setTimeout(r, 300));
    expect(count()).toBe(n);
  });

  it('redefinir também confirma o e-mail (o link veio da caixa de entrada)', async () => {
    const u = await signUp();
    await post('/auth/forgot-password', { email: u.email });
    const token = tokenOf(await nextMail(u.email, 'Redefinir'));
    const next = testPassword();
    await post('/auth/reset-password', { token, password: next });
    const cookie = await login(u.email, next);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', remoteAddress: nextIp(), headers: { cookie } });
    expect((me.json() as { user: { emailVerified: boolean } }).user.emailVerified).toBe(true);
  });

  it('trocar a senha por dentro invalida um link de redefinição pendente', async () => {
    const u = await signUp();
    await post('/auth/forgot-password', { email: u.email });
    const token = tokenOf(await nextMail(u.email, 'Redefinir'));
    const cookie = await login(u.email, u.password);
    const change = await post('/auth/password', { currentPassword: u.password, newPassword: testPassword() }, cookie);
    expect(change.statusCode).toBe(204);
    expect((await post('/auth/reset-password', { token, password: testPassword() })).statusCode).toBe(400);
  });

  it('o e-mail não leva o nome de exibição (saudação fixa)', async () => {
    const u = await signUp();
    const m = await nextMail(u.email, 'Confirme');
    expect(m.text.startsWith('Olá!')).toBe(true);
  });
});
