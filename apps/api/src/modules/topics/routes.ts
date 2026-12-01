import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createTopicSchema,
  errorResponseSchema,
  idParamSchema,
  topicSchema,
  topicsResponseSchema,
  updateTopicSchema,
} from '@cortex/shared';
import { createTopicsService } from './service.js';

export const topicsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createTopicsService(app.prisma);
  const errors = { 400: errorResponseSchema, 404: errorResponseSchema };

  app.get(
    '/tracks/:id/topics',
    {
      schema: {
        params: idParamSchema,
        response: { 200: topicsResponseSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.listByTrack(req.params.id),
  );

  app.post(
    '/topics',
    { schema: { body: createTopicSchema, response: { 201: topicSchema, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/topics/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateTopicSchema,
        response: { 200: topicSchema, ...errors },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/topics/:id',
    {
      schema: {
        params: idParamSchema,
        response: { 204: z.undefined(), 404: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );
};
