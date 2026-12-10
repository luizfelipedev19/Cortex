import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  generatePlanResponseSchema,
  generatePlanSchema,
  clearPlanQuerySchema,
  idParamSchema,
  overdueSchema,
  rescheduleResponseSchema,
  rescheduleSchema,
  planItemSchema,
  planQuerySchema,
  planResponseSchema,
  updatePlanItemSchema,
} from '@cortex/shared';
import { createPlanService } from './service.js';

export const planRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createPlanService(app.prisma);
  const err = errorResponseSchema;

  app.get(
    '/plan',
    { schema: { querystring: planQuerySchema, response: { 200: planResponseSchema } } },
    async (req) => ({ items: await service.list(req.query) }),
  );

  app.post(
    '/tracks/:id/plan/generate',
    {
      schema: {
        params: idParamSchema,
        body: generatePlanSchema,
        response: { 200: generatePlanResponseSchema, 400: err, 404: err },
      },
    },
    async (req) => service.generate(req.params.id, req.body),
  );

  app.delete(
    '/tracks/:id/plan',
    { schema: { params: idParamSchema, querystring: clearPlanQuerySchema, response: { 204: z.undefined() } } },
    async (req, reply) => {
      await service.clear(req.params.id, req.query.scope);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/plan/overdue',
    { schema: { response: { 200: z.object({ removed: z.number().int() }) } } },
    async () => service.clearOverdue(),
  );

  app.delete(
    '/plan/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err } } },
    async (req, reply) => {
      await service.removeItem(req.params.id);
      return reply.code(204).send();
    },
  );

  app.get('/plan/overdue', { schema: { response: { 200: overdueSchema } } }, async () => service.overdue());

  app.post(
    '/plan/reschedule',
    { schema: { body: rescheduleSchema, response: { 200: rescheduleResponseSchema } } },
    async (req) => service.reschedule(req.body),
  );

  app.patch(
    '/plan/:id',
    {
      schema: {
        params: idParamSchema,
        body: updatePlanItemSchema,
        response: { 200: planItemSchema, 404: err },
      },
    },
    async (req) => service.setDone(req.params.id, req.body.done),
  );
};
