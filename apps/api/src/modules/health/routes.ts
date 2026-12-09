import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const healthOk = z.object({ status: z.literal('ok'), db: z.literal('up') });
const healthDown = z.object({ status: z.literal('error'), db: z.literal('down') });

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      config: { public: true },
      schema: { response: { 200: healthOk, 503: healthDown } },
    },
    async (_req, reply) => {
      try {
        await app.prismaRoot.$queryRaw`SELECT 1`;
        return { status: 'ok' as const, db: 'up' as const };
      } catch (err) {
        app.log.error({ err }, 'health check: banco indisponível');
        return reply.code(503).send({ status: 'error', db: 'down' });
      }
    },
  );
};
