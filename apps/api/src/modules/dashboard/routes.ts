import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { dashboardTodaySchema } from '@cortex/shared';
import { createDashboardService } from './service.js';

export const dashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createDashboardService(app.prisma);

  app.get(
    '/dashboard/today',
    { schema: { response: { 200: dashboardTodaySchema } } },
    async () => service.today(),
  );
};
