import fp from 'fastify-plugin';
import { PrismaMssql } from '@prisma/adapter-mssql';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../config.js';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export function createPrisma(config: Config): PrismaClient {
  // Objeto de config (e não connection string) evita escaping da senha.
  const adapter = new PrismaMssql({
    server: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    connectionTimeout: 15_000,
    pool: { min: 1, max: 5 },
    options: { encrypt: true, trustServerCertificate: config.DB_TRUST_SERVER_CERT },
  });
  return new PrismaClient({ adapter });
}

interface DbOptions {
  config: Config;
  prisma?: PrismaClient;
}

export const dbPlugin = fp<DbOptions>(
  async (app, { config, prisma }) => {
    const client = prisma ?? createPrisma(config);
    app.decorate('prisma', client);
    app.addHook('onClose', async () => {
      await client.$disconnect();
    });
  },
  { name: 'db' },
);
