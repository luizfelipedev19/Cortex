import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  idParamSchema,
  tagsQuerySchema,
  tagsResponseSchema,
} from '@cortex/shared';
import { createTagsService } from './service.js';

export const tagsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createTagsService(app.prisma);

  app.get(
    '/tags',
    { schema: { querystring: tagsQuerySchema, response: { 200: tagsResponseSchema } } },
    async (req) => service.list(req.query.q),
  );

  app.delete(
    '/tags/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: errorResponseSchema } } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );
};
