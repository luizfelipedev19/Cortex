import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { hash } from '@node-rs/argon2';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createAuthRepository } from '../../src/modules/auth/repository.js';
import { createPrisma } from '../../src/plugins/db.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

const COOKIE = 'cortex_session';

export const config = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_HOST: process.env.DB_HOST ?? 'localhost',
  DB_PORT: process.env.DB_PORT ?? '1433',
  DB_NAME: process.env.DB_NAME ?? 'cortex',
  DB_USER: process.env.DB_USER ?? 'sa',
  DB_PASSWORD: process.env.DB_PASSWORD ?? 'x',
  DB_TRUST_SERVER_CERT: process.env.DB_TRUST_SERVER_CERT ?? 'false',
  SESSION_SECRET: 'a'.repeat(32),
});

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

export interface Harness {
  app: FastifyInstance;
  /** Cliente SEM escopo de usuário (vê todas as contas): use `userId` em criações diretas. */
  prisma: PrismaClient;
  /** Dono dos dados criados por `api()`. */
  userId: string;
  email: string;
  password: string;
  /** Request autenticada (cookie de sessão do usuário de teste). */
  api(method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  /** Request sem cookie. */
  anon(method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  close(): Promise<void>;
}

// IP distinto por request para não esbarrar no rate limit do login.
let ipSeq = 0;
export const nextIp = (): string => {
  ipSeq += 1;
  return `10.${(process.pid % 200) + 20}.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
};

export const testEmail = (prefix = 't'): string => `${prefix}_${randomUUID().slice(0, 8)}@teste.local`;
export const testPassword = (): string => `pw-${randomUUID()}`;

/** Cria uma conta direto no banco (sem passar pelo cadastro, que tem limite por IP). */
export async function createTestUser(
  prisma: PrismaClient,
  email = testEmail(),
  password = testPassword(),
): Promise<{ id: string; email: string; password: string }> {
  const user = await prisma.user.create({
    data: { email, displayName: email.split('@')[0]!, passwordHash: await hash(password) },
  });
  return { id: user.id, email, password };
}

/** Apaga a conta e todos os dados dela (usa o mesmo caminho da exclusão de conta). */
export async function deleteTestUser(prisma: PrismaClient, userId: string): Promise<void> {
  await createAuthRepository(prisma).deleteAccount(userId);
}

export async function setupHarness(): Promise<Harness> {
  const prisma = createPrisma(config);
  const { id: userId, email, password } = await createTestUser(prisma);

  // Prisma próprio por app: o onClose do plugin db faz $disconnect no client injetado.
  const app = await buildApp(config, { prisma: createPrisma(config) });
  await app.ready();

  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
    remoteAddress: nextIp(),
  });
  expect(loginRes.statusCode).toBe(200);
  const cookie = loginRes.cookies.find((c) => c.name === COOKIE);
  expect(cookie).toBeDefined();
  const cookieHeader = `${COOKIE}=${encodeURIComponent(cookie!.value)}`;

  const send = (
    withCookie: boolean,
    method: Method,
    url: string,
    payload?: unknown,
  ): Promise<LightMyRequestResponse> => {
    const opts: InjectOptions = {
      method,
      url: `/api/v1${url}`,
      remoteAddress: nextIp(),
      headers: withCookie ? { cookie: cookieHeader } : {},
    };
    if (payload !== undefined) opts.payload = payload as Record<string, unknown>;
    return app.inject(opts);
  };

  return {
    app,
    prisma,
    userId,
    email,
    password,
    api: (m, u, p) => send(true, m, u, p),
    anon: (m, u, p) => send(false, m, u, p),
    close: async () => {
      await deleteTestUser(prisma, userId);
      await app.close();
      await prisma.$disconnect();
    },
  };
}

export const uniq = (prefix: string): string => `${prefix}-${randomUUID()}`;

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export function expectIso(v: unknown): void {
  expect(typeof v).toBe('string');
  expect(v as string).toMatch(ISO_RE);
  expect(Number.isNaN(Date.parse(v as string))).toBe(false);
}
export { loginBodySchema, authUserResponseSchema, errorResponseSchema } from '@cortex/shared';

export interface TestUser {
  id: string;
  email: string;
  password: string;
  /** Request autenticada como esta conta, no mesmo app do harness. */
  api(method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  cookie: string;
}

/** Cria outra conta e a autentica no app do harness (para testes entre contas). */
export async function addUser(h: Harness): Promise<TestUser> {
  const { id, email, password } = await createTestUser(h.prisma);
  const login = await h.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
    remoteAddress: nextIp(),
  });
  expect(login.statusCode).toBe(200);
  const c = login.cookies.find((x) => x.name === COOKIE)!;
  const cookie = `${COOKIE}=${encodeURIComponent(c.value)}`;
  return {
    id,
    email,
    password,
    cookie,
    api: (method, url, payload) => {
      const opts: InjectOptions = { method, url: `/api/v1${url}`, remoteAddress: nextIp(), headers: { cookie } };
      if (payload !== undefined) opts.payload = payload as Record<string, unknown>;
      return h.app.inject(opts);
    },
  };
}
