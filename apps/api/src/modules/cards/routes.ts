import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  cardActionSchema,
  cardDetailSchema,
  cardReviewsPageSchema,
  cardsPageSchema,
  cardsQuerySchema,
  createCardSchema,
  errorResponseSchema,
  idParamSchema,
  paginationQuerySchema,
  updateCardSchema,
} from '@cortex/shared';
import { createCardsService } from './service.js';

export const cardsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createCardsService(app.prisma);
  const errors = { 400: errorResponseSchema, 404: errorResponseSchema };

  app.get(
    '/cards',
    { schema: { querystring: cardsQuerySchema, response: { 200: cardsPageSchema } } },
    async (req) => service.list(req.query),
  );

  app.get(
    '/cards/:id',
    {
      schema: {
        params: idParamSchema,
        response: { 200: cardDetailSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.get(req.params.id),
  );

  app.post(
    '/cards',
    { schema: { body: createCardSchema, response: { 201: cardDetailSchema, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/cards/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateCardSchema,
        response: { 200: cardDetailSchema, ...errors },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/cards/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: errorResponseSchema } } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/cards/:id/:action',
    {
      schema: {
        params: idParamSchema.extend({ action: cardActionSchema }),
        response: { 200: cardDetailSchema, ...errors },
      },
    },
    async (req) => service.act(req.params.id, req.params.action),
  );

  app.get(
    '/cards/:id/reviews',
    {
      schema: {
        params: idParamSchema,
        querystring: paginationQuerySchema,
        response: { 200: cardReviewsPageSchema, 404: errorResponseSchema },
      },
    },
    async (req) => service.reviews(req.params.id, req.query.page, req.query.pageSize),
  );
};
