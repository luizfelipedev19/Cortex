import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  answerBodySchema,
  answerResponseSchema,
  errorResponseSchema,
  itemIdParamSchema,
  queueQuerySchema,
  queueResponseSchema,
} from '@cortex/shared';
import { createReviewService } from './service.js';

export const reviewRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createReviewService(app.prisma);

  app.get(
    '/review/queue',
    { schema: { querystring: queueQuerySchema, response: { 200: queueResponseSchema } } },
    async (req) => service.queue(req.query.limit),
  );

  app.post(
    '/review/items/:itemId/answer',
    {
      schema: {
        params: itemIdParamSchema,
        body: answerBodySchema,
        response: {
          200: answerResponseSchema,
          400: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (req) => service.answer(req.params.itemId, req.body),
  );
};
