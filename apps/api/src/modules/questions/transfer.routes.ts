import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  errorResponseSchema,
  exportQuerySchema,
  importReportSchema,
  importRequestSchema,
} from '@cortex/shared';
import { createQuestionsTransferService } from './transfer.service.js';

export const questionsTransferRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createQuestionsTransferService(app.prisma);

  app.post(
    '/questions/import',
    {
      // 5 MB de content escapados em JSON passam do limite padrão (1 MiB).
      bodyLimit: 12 * 1024 * 1024,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        body: importRequestSchema,
        response: { 200: importReportSchema, 404: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (req) => service.importQuestions(req.body),
  );

  app.get('/questions/export', { schema: { querystring: exportQuerySchema } }, async (req, reply) => {
    const out = await service.exportQuestions(req.query, req.log);
    return reply
      .header('Content-Type', out.contentType)
      .header('Content-Disposition', `attachment; filename=${out.filename}`)
      .header('Cache-Control', 'no-store')
      .send(out.stream);
  });
};
