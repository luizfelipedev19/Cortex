import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  attemptResultSchema,
  attemptsPageSchema,
  createAttemptSchema,
  createQuestionSchema,
  errorResponseSchema,
  idParamSchema,
  paginationQuerySchema,
  questionDetailSchema,
  questionPracticeSchema,
  questionsPageSchema,
  questionsQuerySchema,
  updateQuestionSchema,
} from '@cortex/shared';
import { createQuestionsService } from './service.js';

export const questionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createQuestionsService(app.prisma);
  const errors = { 400: errorResponseSchema, 404: errorResponseSchema };

  app.get(
    '/questions',
    { schema: { querystring: questionsQuerySchema, response: { 200: questionsPageSchema } } },
    async (req) => service.list(req.query),
  );

  app.get(
    '/questions/:id',
    {
      schema: {
        params: idParamSchema,
        response: { 200: questionDetailSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.get(req.params.id),
  );

  app.post(
    '/questions',
    { schema: { body: createQuestionSchema, response: { 201: questionDetailSchema, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/questions/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateQuestionSchema,
        response: { 200: questionDetailSchema, ...errors },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/questions/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: errorResponseSchema } } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );

  app.get(
    '/questions/:id/practice',
    {
      schema: {
        params: idParamSchema,
        response: { 200: questionPracticeSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.practice(req.params.id),
  );

  app.post(
    '/questions/:id/attempts',
    {
      schema: {
        params: idParamSchema,
        body: createAttemptSchema,
        response: {
          200: attemptResultSchema,
          201: attemptResultSchema,
          400: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (req, reply) => {
      const { result, created } = await service.answer(req.params.id, req.body);
      return reply.code(created ? 201 : 200).send(result);
    },
  );

  app.get(
    '/questions/:id/attempts',
    {
      schema: {
        params: idParamSchema,
        querystring: paginationQuerySchema,
        response: { 200: attemptsPageSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.attempts(req.params.id, req.query.page, req.query.pageSize),
  );
};
