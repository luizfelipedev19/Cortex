import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { createExportService } from './service.js';

export const accountExportRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createExportService(app.prisma);

  // Sem schema de resposta: é um arquivo JSON grande para download.
  app.get('/account/export', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async (req, reply) => {
    const u = req.user!;
    const data = await service.build({ email: u.email, displayName: u.displayName, headline: u.headline });
    const stamp = new Date().toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="cortexo-meus-dados-${stamp}.json"`)
      .header('Cache-Control', 'no-store')
      .send(JSON.stringify(data, null, 2));
  });
};
