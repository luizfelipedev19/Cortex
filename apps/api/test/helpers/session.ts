import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { hash } from '@node-rs/argon2';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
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
  prisma: PrismaClient;
  /** Request autenticada (cookie de sessão do usuário de teste). */
  api(method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  /** Request sem cookie. */
  anon(method: Method, url: string, payload?: unknown): Promise<LightMyRequestResponse>;
  close(): Promise<void>;
}

// IP distinto por request para não esbarrar no rate limit do login.
let ipSeq = 0;
const nextIp = (): string => {
  ipSeq += 1;
  return `10.${(process.pid % 200) + 20}.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
};

export async function setupHarness(): Promise<Harness> {
  const prisma = createPrisma(config);
  const username = `t_${randomUUID().slice(0, 8)}`;
  const password = `pw-${randomUUID()}`;
  await prisma.user.create({ data: { username, passwordHash: await hash(password) } });

  // Prisma próprio por app: o onClose do plugin db faz $disconnect no client injetado.
  const app = await buildApp(config, { prisma: createPrisma(config) });
  await app.ready();

  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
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
    api: (m, u, p) => send(true, m, u, p),
    anon: (m, u, p) => send(false, m, u, p),
    close: async () => {
      await prisma.user.deleteMany({ where: { username } });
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
