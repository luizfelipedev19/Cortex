import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema } from '@cortex/shared';
import { IMAGE_TYPES, createProfileService } from './service.js';

const paramsSchema = z.object({ kind: z.enum(['avatar', 'banner']) });
const versionsSchema = z.object({ avatarVersion: z.number().int(), bannerVersion: z.number().int() });

export const profileRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createProfileService(app.prisma);
  const err = errorResponseSchema;

  // O corpo é a imagem crua. Os analisadores valem só neste plugin (encapsulado), não para o resto da API.
  app.addContentTypeParser(IMAGE_TYPES, { parseAs: 'buffer', bodyLimit: 1_000_000 }, (_req, body, done) => {
    done(null, body);
  });

  app.put(
    '/profile/:kind',
    {
      bodyLimit: 1_000_000,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { params: paramsSchema, response: { 200: versionsSchema, 400: err, 413: err, 415: err } },
    },
    async (req) => service.save(req.params.kind, String(req.headers['content-type'] ?? '').split(';')[0]!.trim(), req.body),
  );

  // Só o próprio dono lê a imagem (não há perfil público): o escopo do cliente garante isso.
  app.get(
    '/profile/:kind',
    // Sem schema de resposta: o corpo é binário (o 404 sai pelo tratador de erros padrão).
    { schema: { params: paramsSchema } },
    async (req, reply) => {
      const img = await service.read(req.params.kind);
      // A URL só traz um contador por conta, então duas contas no mesmo navegador poderiam repetir a mesma URL.
      // Por isso o cache sempre revalida (com o cookie de quem está logado) em vez de reaproveitar sem perguntar.
      const etag = `"${createHash('sha1').update(img.data).digest('hex')}"`;
      reply
        .header('ETag', etag)
        .header('Cache-Control', 'private, no-cache')
        .header('Vary', 'Cookie')
        .header('X-Content-Type-Options', 'nosniff');
      if (req.headers['if-none-match'] === etag) return reply.code(304).send();
      return reply.header('Content-Type', img.contentType).send(img.data);
    },
  );

  app.delete(
    '/profile/:kind',
    { schema: { params: paramsSchema, response: { 204: z.undefined() } } },
    async (req, reply) => {
      await service.remove(req.params.kind);
      return reply.code(204).send();
    },
  );
};
