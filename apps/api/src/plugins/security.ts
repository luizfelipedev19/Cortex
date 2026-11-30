import fp from 'fastify-plugin';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { Config } from '../config.js';

export const securityPlugin = fp<{ config: Config }>(
  async (app, { config }) => {
    await app.register(helmet);
    await app.register(cors, {
      origin: config.CORS_ORIGIN.length > 0 ? config.CORS_ORIGIN : false,
      credentials: true,
    });
    await app.register(cookie, { secret: config.SESSION_SECRET });
    // global: false — limites são aplicados por rota (ex.: login em U3).
    await app.register(rateLimit, { global: false });
  },
  { name: 'security' },
);
