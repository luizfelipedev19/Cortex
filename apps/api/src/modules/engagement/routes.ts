import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  achievementsCheckResponseSchema,
  achievementsResponseSchema,
  weeklySummarySchema,
} from '@cortex/shared';
import { createEngagementService } from './service.js';

export const engagementRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createEngagementService(app.prisma);

  app.get('/achievements', { schema: { response: { 200: achievementsResponseSchema } } }, () => service.list());

  app.post(
    '/achievements/check',
    { schema: { response: { 200: achievementsCheckResponseSchema } } },
    () => service.check(),
  );

  app.get('/stats/weekly', { schema: { response: { 200: weeklySummarySchema } } }, () => service.weekly());
};
