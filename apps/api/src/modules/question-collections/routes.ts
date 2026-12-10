import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  bulkQuestionsResponseSchema,
  bulkQuestionsSchema,
  createQuestionCollectionSchema,
  errorResponseSchema,
  idParamSchema,
  questionCollectionSchema,
  questionCollectionsResponseSchema,
  updateQuestionCollectionSchema,
} from '@cortex/shared';
import { createQuestionCollectionsService } from './service.js';

export const questionCollectionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createQuestionCollectionsService(app.prisma);
  const err = errorResponseSchema;

  app.get('/question-collections', { schema: { response: { 200: questionCollectionsResponseSchema } } }, async () => service.list());

  app.post(
    '/question-collections',
    { schema: { body: createQuestionCollectionSchema, response: { 201: questionCollectionSchema, 409: err } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body.name)),
  );

  app.patch(
    '/question-collections/:id',
    { schema: { params: idParamSchema, body: updateQuestionCollectionSchema, response: { 204: z.undefined(), 404: err } } },
    async (req, reply) => {
      await service.rename(req.params.id, req.body.name);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/question-collections/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err } } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/questions/bulk',
    { schema: { body: bulkQuestionsSchema, response: { 200: bulkQuestionsResponseSchema, 400: err } } },
    async (req) => service.bulk(req.body),
  );
};
