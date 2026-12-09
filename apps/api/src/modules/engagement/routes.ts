import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  achievementsCheckResponseSchema,
  achievementsResponseSchema,
  activityQuerySchema,
  activityResponseSchema,
  profileStatsSchema,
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

  app.get(
    '/stats/activity',
    { schema: { querystring: activityQuerySchema, response: { 200: activityResponseSchema } } },
    (req) => service.activity(req.query.days),
  );

  app.get('/profile/stats', { schema: { response: { 200: profileStatsSchema } } }, () => service.profileStats());

  app.get('/stats/weekly', { schema: { response: { 200: weeklySummarySchema } } }, () => service.weekly());
};
