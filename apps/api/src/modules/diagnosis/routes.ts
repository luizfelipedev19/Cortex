import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { diagnosisSchema } from '@cortex/shared';
import { createDiagnosisService } from './service.js';

export const diagnosisRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createDiagnosisService(app.prisma);
  app.get('/stats/diagnosis', { schema: { response: { 200: diagnosisSchema } } }, () => service.get());
};
