import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { hash } from '@node-rs/argon2';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPrisma } from '../src/plugins/db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const SECRET = 'a'.repeat(32);
const COOKIE = 'cortex_session';

const env = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_HOST: process.env.DB_HOST ?? 'localhost',
  DB_PORT: process.env.DB_PORT ?? '1433',
  DB_NAME: process.env.DB_NAME ?? 'cortex',
  DB_USER: process.env.DB_USER ?? 'sa',
  DB_PASSWORD: process.env.DB_PASSWORD ?? 'x',
  DB_TRUST_SERVER_CERT: process.env.DB_TRUST_SERVER_CERT ?? 'false',
  SESSION_SECRET: SECRET,
};
const config = loadConfig(env);

const email = `t_${randomUUID().slice(0, 8)}@teste.local`;
const password = `pw-${randomUUID()}`;
let userId = '';
let passwordHash = '';

let prisma: PrismaClient;
let app: FastifyInstance;

// Cada request do app principal usa um IP distinto para não esbarrar no rate limit de login.
let ipSeq = 0;
const nextIp = (): string => {
  ipSeq += 1;
  return `10.1.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`;
};

// Mesmo formato do cookie-signature usado pelo @fastify/cookie: `${valor}.${base64(hmac256)}` sem '='.
function sign(value: string, secret: string): string {
  const mac = createHmac('sha256', secret).update(value).digest('base64').replace(/=+$/, '');
  return `${value}.${mac}`;
}

function sessionCookie(res: LightMyRequestResponse) {
  return res.cookies.find((c) => c.name === COOKIE);
}

function cookieHeader(value: string): string {
  return `${COOKIE}=${encodeURIComponent(value)}`;
}

function login(
  instance: FastifyInstance,
  payload: unknown,
  remoteAddress = nextIp(),
): Promise<LightMyRequestResponse> {
  return instance.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: payload as Record<string, unknown>,
    remoteAddress,
  });
}

async function loginOk(): Promise<string> {
  const res = await login(app, { email, password });
  expect(res.statusCode).toBe(200);
  const c = sessionCookie(res);
  expect(c).toBeDefined();
  return c!.value;
}

function me(instance: FastifyInstance, cookieValue?: string): Promise<LightMyRequestResponse> {
  return instance.inject({
    method: 'GET',
    url: '/api/v1/auth/me',
    remoteAddress: nextIp(),
    headers: cookieValue === undefined ? {} : { cookie: cookieHeader(cookieValue) },
  });
}

async function makeApp(): Promise<FastifyInstance> {
  // Prisma próprio por app: o onClose do plugin db faz $disconnect no client injetado.
  const instance = await buildApp(config, { prisma: createPrisma(config) });
  instance.register(
    async (i) => {
      i.get('/test/protected', async () => ({ ok: true }));
    },
    { prefix: '/api/v1' },
  );
  await instance.ready();
  return instance;
}

beforeAll(async () => {
  prisma = createPrisma(config);
  passwordHash = await hash(password);
  const user = await prisma.user.create({ data: { email, displayName: 'Teste', passwordHash } });
  userId = user.id;
  app = await makeApp();
});

afterAll(async () => {
  await prisma?.user.deleteMany({ where: { email } });
  await app?.close();
  await prisma?.$disconnect();
});

describe('POST /api/v1/auth/login', () => {
  it('200 com credenciais corretas, devolve só {user:{id,email,displayName}}', async () => {
    const res = await login(app, { email, password });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: { id: userId, email, displayName: 'Teste', headline: null, avatarVersion: 0, bannerVersion: 0, emailVerified: false, termsAccepted: false },
    });
  });

  it('não vaza password_hash nem campos de senha', async () => {
    const res = await login(app, { email, password });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(passwordHash);
    expect(res.body).not.toMatch(/password/i);
    expect(res.body).not.toMatch(/session_?version/i);
  });

  it('Set-Cookie cortex_session com HttpOnly, SameSite=Lax, Path=/ e Max-Age do TTL', async () => {
    const res = await login(app, { email, password });
    expect(res.statusCode).toBe(200);
    const c = sessionCookie(res);
    expect(c).toBeDefined();
    expect(c!.value).not.toBe('');
    expect(c!.httpOnly).toBe(true);
    expect(String(c!.sameSite).toLowerCase()).toBe('lax');
    expect(c!.path).toBe('/');
    expect(c!.maxAge).toBe(config.SESSION_TTL_HOURS * 3600);
    // test não é produção: COOKIE_SECURE padrão = false
    expect(c!.secure ?? false).toBe(false);
  });

  it('401 invalid_credentials com senha errada, sem cookie', async () => {
    const res = await login(app, { email, password: `${password}x` });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'invalid_credentials' });
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('401 idêntico para usuário inexistente (sem enumeração)', async () => {
    const wrongPass = await login(app, { email, password: 'nope-nope' });
    const noUser = await login(app, { email: `ghost_${randomUUID().slice(0, 8)}@teste.local`, password });
    expect(noUser.statusCode).toBe(401);
    expect(noUser.json()).toEqual({ error: 'invalid_credentials' });
    expect(noUser.body).toBe(wrongPass.body);
    expect(sessionCookie(noUser)).toBeUndefined();
  });

  it('senha com espaço extra não autentica', async () => {
    const res = await login(app, { email, password: ` ${password}` });
    expect(res.statusCode).toBe(401);
  });

  it.each([
    ['sem email', { password }],
    ['sem password', { email }],
    ['password vazio', { email, password: '' }],
    ['email vazio', { email: '', password }],
    ['email inválido', { email: 'sem-arroba', password }],
    ['tipos errados', { email: 123, password: true }],
  ])('400 com body inválido: %s', async (_label, payload) => {
    const res = await login(app, payload);
    expect(res.statusCode).toBe(400);
    expect(sessionCookie(res)).toBeUndefined();
  });

  it('400 sem body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(400);
  });

  it('e-mail com caixa diferente e espaços é normalizado (mesma conta)', async () => {
    const res = await login(app, { email: `  ${email.toUpperCase()}  `, password });
    expect(res.statusCode).toBe(200);
  });

  it('e-mail longo demais é rejeitado na validação (400)', async () => {
    const res = await login(app, { email: `${'a'.repeat(250)}@x.com`, password });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/v1/auth/me', () => {
  it('200 {user:{id,email,displayName}} com cookie válido', async () => {
    const cookie = await loginOk();
    const res = await me(app, cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: { id: userId, email, displayName: 'Teste', headline: null, avatarVersion: 0, bannerVersion: 0, emailVerified: false, termsAccepted: false },
    });
  });

  it('401 unauthorized sem cookie', async () => {
    const res = await me(app);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('401 com cookie sem assinatura (valor cru)', async () => {
    const cookie = await loginOk();
    const raw = cookie.slice(0, cookie.lastIndexOf('.'));
    const res = await me(app, raw);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('401 com valor adulterado (payload alterado, assinatura original)', async () => {
    const cookie = await loginOk();
    const [first, ...rest] = cookie.split('.');
    const tamperedId = `${first!.startsWith('0') ? '1' : '0'}${first!.slice(1)}`;
    const res = await me(app, [tamperedId, ...rest].join('.'));
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('401 com assinatura alterada', async () => {
    const cookie = await loginOk();
    const last = cookie.slice(-2, -1) === 'A' ? 'B' : 'A';
    const tampered = `${cookie.slice(0, -2)}${last}${cookie.slice(-1)}`;
    expect(tampered).not.toBe(cookie);
    const res = await me(app, tampered);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('401 com lixo no cookie', async () => {
    const res = await me(app, 'garbage');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('401 com cookie assinado por outro secret', async () => {
    const cookie = await loginOk();
    const payload = cookie.slice(0, cookie.lastIndexOf('.'));
    // sanidade: o assinador do teste reproduz o cookie com o secret certo
    expect(sign(payload, SECRET)).toBe(cookie);
    const res = await me(app, sign(payload, 'b'.repeat(32)));
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  describe('cookie forjado com o secret correto (formato userId.version.exp do ADR)', () => {
    const future = (): number => Math.floor(Date.now() / 1000) + 3600;

    it('200 para payload válido (controle)', async () => {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const res = await me(app, sign(`${userId}.${u.sessionVersion}.${future()}`, SECRET));
      expect(res.statusCode).toBe(200);
    });

    it('401 com exp no passado', async () => {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const past = Math.floor(Date.now() / 1000) - 10;
      const res = await me(app, sign(`${userId}.${u.sessionVersion}.${past}`, SECRET));
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'unauthorized' });
    });

    it('401 com session_version diferente do banco', async () => {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const res = await me(app, sign(`${userId}.${u.sessionVersion + 1}.${future()}`, SECRET));
      expect(res.statusCode).toBe(401);
    });

    it('401 com usuário inexistente', async () => {
      const res = await me(app, sign(`${randomUUID()}.0.${future()}`, SECRET));
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'unauthorized' });
    });

    it.each([
      ['exp não numérico', (v: number) => `${userId}.${v}.abc`],
      ['version não numérica', () => `${userId}.x.${future()}`],
      ['campos faltando', () => `${userId}`],
      ['id não-uuid', (v: number) => `not-a-uuid.${v}.${future()}`],
    ])('401 com payload malformado: %s', async (_label, build) => {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const res = await me(app, sign(build(u.sessionVersion), SECRET));
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'unauthorized' });
    });
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('204, limpa o cookie e revoga o cookie antigo', async () => {
    const cookie = await loginOk();
    expect((await me(app, cookie)).statusCode).toBe(200);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader(cookie) },
    });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    const cleared = sessionCookie(res);
    expect(cleared).toBeDefined();
    expect(cleared!.value).toBe('');
    const expired =
      cleared!.maxAge === 0 ||
      (cleared!.expires !== undefined && cleared!.expires.getTime() <= Date.now());
    expect(expired).toBe(true);

    const after = await me(app, cookie);
    expect(after.statusCode).toBe(401);
    expect(after.json()).toEqual({ error: 'unauthorized' });
  });

  it('logout revoga todas as sessões do usuário', async () => {
    const a = await loginOk();
    const b = await loginOk();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader(a) },
    });
    expect(res.statusCode).toBe(204);
    expect((await me(app, a)).statusCode).toBe(401);
    expect((await me(app, b)).statusCode).toBe(401);
  });

  it('novo login após logout volta a funcionar', async () => {
    const old = await loginOk();
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader(old) },
    });
    const fresh = await loginOk();
    expect(fresh).not.toBe(old);
    expect((await me(app, fresh)).statusCode).toBe(200);
  });

  it('204 sem cookie', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(204);
  });

  it('204 com cookie inválido e não altera a sessão vigente', async () => {
    const cookie = await loginOk();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader(sign(`${userId}.999.1`, 'b'.repeat(32))) },
    });
    expect(res.statusCode).toBe(204);
    expect((await me(app, cookie)).statusCode).toBe(200);
  });
});

describe('proteção padrão de /api/v1', () => {
  it('rota fictícia: 401 sem cookie', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/test/protected',
      remoteAddress: nextIp(),
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('rota fictícia: 401 com cookie adulterado', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/test/protected',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader('garbage.sig') },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rota fictícia: 200 com cookie válido', async () => {
    const cookie = await loginOk();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/test/protected',
      remoteAddress: nextIp(),
      headers: { cookie: cookieHeader(cookie) },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('/health é público', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', remoteAddress: nextIp() });
    expect(res.statusCode).not.toBe(401);
    expect(res.statusCode).toBe(200);
  });
});

describe('rate limit do login', () => {
  let rl: FastifyInstance | undefined;
  afterAll(async () => {
    await rl?.close();
  });

  it('429 na 6ª tentativa no mesmo minuto pelo mesmo IP; outro IP não é afetado', async () => {
    rl = await buildApp(config, { prisma: createPrisma(config) });
    await rl.ready();
    const ip = '192.0.2.10';
    for (let i = 1; i <= 5; i++) {
      const res = await login(rl, { email, password: 'wrong-password' }, ip);
      expect(res.statusCode, `tentativa ${i}`).toBe(401);
    }
    const sixth = await login(rl, { email, password }, ip);
    expect(sixth.statusCode).toBe(429);
    expect(sessionCookie(sixth)).toBeUndefined();

    const other = await login(rl, { email, password }, '192.0.2.11');
    expect(other.statusCode).toBe(200);
  });
});
