import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  examsEvolutionQuerySchema,
  examsEvolutionSchema,
  idParamSchema,
  progressResponseSchema,
} from '@cortex/shared';
import { createStatsService } from './service.js';

export const statsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createStatsService(app.prisma);
  const err = errorResponseSchema;

  app.get(
    '/stats/tracks/:id/progress',
    {
      schema: {
        params: idParamSchema,
        response: { 200: progressResponseSchema, 400: err, 404: err },
      },
    },
    async (req) => service.progress(req.params.id),
  );

  app.get(
    '/stats/tracks/:id/exams',
    {
      schema: {
        params: idParamSchema,
        querystring: examsEvolutionQuerySchema,
        response: { 200: examsEvolutionSchema, 404: err },
      },
    },
    async (req) => service.examsEvolution(req.params.id, req.query.limit),
  );
};
