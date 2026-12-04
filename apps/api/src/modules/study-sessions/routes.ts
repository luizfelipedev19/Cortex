import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createStudySessionSchema,
  errorResponseSchema,
  idParamSchema,
  studySessionSchema,
  studySessionsPageSchema,
  studySessionsQuerySchema,
} from '@cortex/shared';
import { createStudySessionsService } from './service.js';

export const studySessionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createStudySessionsService(app.prisma);
  const err = errorResponseSchema;

  app.post(
    '/study-sessions',
    {
      schema: {
        body: createStudySessionSchema,
        response: { 200: studySessionSchema, 201: studySessionSchema, 400: err, 404: err },
      },
    },
    async (req, reply) => {
      const { session, created } = await service.create(req.body);
      return reply.code(created ? 201 : 200).send(session);
    },
  );

  app.get(
    '/study-sessions',
    { schema: { querystring: studySessionsQuerySchema, response: { 200: studySessionsPageSchema } } },
    async (req) => service.list(req.query),
  );

  app.delete(
    '/study-sessions/:id',
    {
      schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err } },
    },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );
};
