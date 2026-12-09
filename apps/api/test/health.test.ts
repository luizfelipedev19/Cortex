import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const env = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_HOST: process.env.DB_HOST ?? 'localhost',
  DB_PORT: process.env.DB_PORT ?? '1433',
  DB_NAME: process.env.DB_NAME ?? 'cortex',
  DB_USER: process.env.DB_USER ?? 'sa',
  DB_PASSWORD: process.env.DB_PASSWORD ?? 'x',
  DB_TRUST_SERVER_CERT: process.env.DB_TRUST_SERVER_CERT ?? 'false',
  SESSION_SECRET: 'a'.repeat(32),
};

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('GET /health', () => {
  it('200 com banco disponível', async () => {
    app = await buildApp(loadConfig(env));
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: 'up' });
  });

  it('503 quando o banco falha', async () => {
    const fake = {
      $extends() {
        return fake;
      },
      $queryRaw: async () => {
        throw new Error('db down');
      },
      $disconnect: async () => {},
    } as unknown as PrismaClient;
    app = await buildApp(loadConfig(env), { prisma: fake });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'error', db: 'down' });
  });
});

describe('loadConfig', () => {
  it('falha com SESSION_SECRET curto', () => {
    expect(() => loadConfig({ ...env, SESSION_SECRET: 'curto' })).toThrow(/SESSION_SECRET/);
  });
});
