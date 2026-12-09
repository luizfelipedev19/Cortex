import { afterAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { EXAMPLE_SESSION_SECRETS, loadConfig } from '../src/config.js';
import { createPrisma } from '../src/plugins/db.js';

const baseEnv = {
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

const apps: FastifyInstance[] = [];
afterAll(async () => {
  await Promise.all(apps.map((a) => a.close()));
});

async function makeApp(trustProxy: string): Promise<FastifyInstance> {
  const config = loadConfig({ ...baseEnv, TRUST_PROXY: trustProxy });
  const app = await buildApp(config, { prisma: createPrisma(config) });
  await app.ready();
  apps.push(app);
  return app;
}

// Falha de login (401) não depende de usuário existente; o limite conta por IP.
function attempt(app: FastifyInstance, xff: string, remoteAddress = '10.9.0.1') {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: 'nao-existe@teste.local', password: 'errada' },
    remoteAddress,
    headers: { 'x-forwarded-for': xff },
  });
}

describe('TRUST_PROXY e rate limit do login', () => {
  it('TRUST_PROXY=1: forjar o início do X-Forwarded-For não escapa do limite (429 na 6ª)', async () => {
    const app = await makeApp('1');
    // O proxy (remoteAddress) anexa o IP real (203.0.113.7) ao final; o atacante controla só o que vem antes.
    for (let i = 1; i <= 5; i++) {
      const res = await attempt(app, `198.51.100.${i}, 203.0.113.7`);
      expect(res.statusCode, `tentativa ${i}`).toBe(401);
    }
    const sixth = await attempt(app, '198.51.100.99, 203.0.113.7');
    expect(sixth.statusCode).toBe(429);
  });

  it('TRUST_PROXY=1: clientes reais distintos (último salto) têm limites separados', async () => {
    const app = await makeApp('1');
    for (let i = 1; i <= 5; i++) await attempt(app, '198.51.100.1, 203.0.113.50');
    expect((await attempt(app, '198.51.100.1, 203.0.113.50')).statusCode).toBe(429);
    expect((await attempt(app, '198.51.100.1, 203.0.113.51')).statusCode).toBe(401);
  });

  it('TRUST_PROXY=0 (padrão): X-Forwarded-For é ignorado', async () => {
    const app = await makeApp('0');
    for (let i = 1; i <= 5; i++) {
      expect((await attempt(app, `198.51.100.${i}`)).statusCode).toBe(401);
    }
    expect((await attempt(app, '198.51.100.99')).statusCode).toBe(429);
  });
});

describe('loadConfig: segredos e TRUST_PROXY', () => {
  const prod = { ...baseEnv, NODE_ENV: 'production' };

  it.each(EXAMPLE_SESSION_SECRETS)(
    'produção recusa o SESSION_SECRET de exemplo (atual e antigo), mesmo numa lista: %s',
    (example) => {
      expect(() => loadConfig({ ...prod, SESSION_SECRET: example })).toThrow(/\.env\.example/);
      expect(() =>
        loadConfig({ ...prod, SESSION_SECRET: `${'b'.repeat(32)},${example}` }),
      ).toThrow(/\.env\.example/);
    },
  );

  it('recusa segredo com menos de 32 caracteres (qualquer item da lista)', () => {
    expect(() => loadConfig({ ...prod, SESSION_SECRET: 'curto' })).toThrow(/32/);
    expect(() => loadConfig({ ...prod, SESSION_SECRET: `${'b'.repeat(32)},curto` })).toThrow(/32/);
  });

  it('aceita lista de segredos para rotação', () => {
    const c = loadConfig({ ...prod, SESSION_SECRET: `${'b'.repeat(32)}, ${'c'.repeat(40)}` });
    expect(c.SESSION_SECRET).toEqual(['b'.repeat(32), 'c'.repeat(40)]);
  });

  it('TRUST_PROXY: inteiro >= 0; false=0; true e negativos são rejeitados', () => {
    expect(loadConfig(baseEnv).TRUST_PROXY).toBe(0);
    expect(loadConfig({ ...baseEnv, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(0);
    expect(loadConfig({ ...baseEnv, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    expect(() => loadConfig({ ...baseEnv, TRUST_PROXY: 'true' })).toThrow();
    expect(() => loadConfig({ ...baseEnv, TRUST_PROXY: '-1' })).toThrow();
  });
});
