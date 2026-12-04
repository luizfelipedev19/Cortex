import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createExamSchema,
  errorResponseSchema,
  examAnswerSavedSchema,
  examCardsBodySchema,
  examCardsResultSchema,
  examPlanSchema,
  examPositionParamSchema,
  examQuestionViewSchema,
  examResultSchema,
  examSessionSchema,
  examsPageSchema,
  examsQuerySchema,
  idParamSchema,
  saveExamAnswerSchema,
} from '@cortex/shared';
import { createExamsService } from './service.js';

// Criação de simulado e geração de cards são caras (seleção/lote em transação): 30 por minuto por IP.
const LIMIT = { max: 30, timeWindow: '1 minute' };

const createdSchema = z.object({ exam: examSessionSchema, plan: examPlanSchema });

export const examsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createExamsService(app.prisma);
  const err = errorResponseSchema;

  app.post(
    '/exams',
    {
      config: { rateLimit: LIMIT },
      schema: {
        body: createExamSchema,
        response: {
          200: z.union([createdSchema, examPlanSchema]),
          201: createdSchema,
          400: err,
          404: err,
          409: err,
          503: err,
        },
      },
    },
    async (req, reply) => {
      const out = await service.create(req.body);
      if (out.dryRun) return reply.code(200).send(out.plan);
      return reply.code(out.created ? 201 : 200).send({ exam: out.exam, plan: out.plan });
    },
  );

  app.get(
    '/exams',
    { schema: { querystring: examsQuerySchema, response: { 200: examsPageSchema } } },
    async (req) => service.list(req.query),
  );

  app.get(
    '/exams/:id',
    { schema: { params: idParamSchema, response: { 200: examSessionSchema, 404: err } } },
    async (req) => service.get(req.params.id),
  );

  app.get(
    '/exams/:id/questions/:position',
    {
      schema: {
        params: examPositionParamSchema,
        response: { 200: examQuestionViewSchema, 404: err, 409: err },
      },
    },
    async (req) => service.question(req.params.id, req.params.position),
  );

  app.put(
    '/exams/:id/questions/:position',
    {
      schema: {
        params: examPositionParamSchema,
        body: saveExamAnswerSchema,
        response: { 200: examAnswerSavedSchema, 400: err, 404: err, 409: err, 503: err },
      },
    },
    async (req) => service.save(req.params.id, req.params.position, req.body),
  );

  const stateChange = { params: idParamSchema, response: { 200: examSessionSchema, 404: err, 409: err, 503: err } };
  app.post('/exams/:id/pause', { schema: stateChange }, async (req) => service.pause(req.params.id));
  app.post('/exams/:id/resume', { schema: stateChange }, async (req) => service.resume(req.params.id));

  app.post(
    '/exams/:id/finish',
    { schema: { params: idParamSchema, response: { 200: examResultSchema, 404: err, 409: err, 503: err } } },
    async (req) => service.finish(req.params.id),
  );

  app.post(
    '/exams/:id/cards',
    {
      config: { rateLimit: LIMIT },
      schema: {
        params: idParamSchema,
        body: examCardsBodySchema,
        response: { 200: examCardsResultSchema, 400: err, 404: err, 409: err, 503: err },
      },
    },
    async (req) => service.createCards(req.params.id, req.body),
  );

  app.delete(
    '/exams/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err, 409: err, 503: err } } },
    async (req, reply) => {
      await service.abandon(req.params.id);
      return reply.code(204).send();
    },
  );

  app.get(
    '/exams/:id/result',
    { schema: { params: idParamSchema, response: { 200: examResultSchema, 404: err, 409: err } } },
    async (req) => service.result(req.params.id),
  );
};
