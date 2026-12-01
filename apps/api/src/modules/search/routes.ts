import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { searchQuerySchema, searchResponseSchema } from '@cortex/shared';
import { createSearchService } from './service.js';

export const searchRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createSearchService(app.prisma);

  app.get(
    '/search',
    { schema: { querystring: searchQuerySchema, response: { 200: searchResponseSchema } } },
    async (req) => service.search(req.query),
  );
};
