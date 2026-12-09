import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema } from '@cortex/shared';
import { IMAGE_TYPES } from '../profile/service.js';
import { MAX_NOTE_IMAGE_BYTES, createNoteImagesService } from './service.js';

const paramsSchema = z.object({ id: z.uuid() });

export const noteImagesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createNoteImagesService(app.prisma);
  const err = errorResponseSchema;

  // Plugin encapsulado: os analisadores de imagem crua não valem para o resto da API.
  app.addContentTypeParser(IMAGE_TYPES, { parseAs: 'buffer', bodyLimit: MAX_NOTE_IMAGE_BYTES }, (_req, body, done) => {
    done(null, body);
  });

  app.post(
    '/note-images',
    {
      bodyLimit: MAX_NOTE_IMAGE_BYTES,
      config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
      schema: {
        response: { 201: z.object({ id: z.uuid(), url: z.string() }), 400: err, 409: err, 413: err, 415: err },
      },
    },
    async (req, reply) => {
      const type = String(req.headers['content-type'] ?? '').split(';')[0]!.trim();
      return reply.code(201).send(await service.save(type, req.body));
    },
  );

  // Só o dono lê (o escopo do cliente filtra por usuário); outro usuário recebe 404.
  app.get('/note-images/:id', { schema: { params: paramsSchema } }, async (req, reply) => {
    const img = await service.read(req.params.id);
    const etag = `"${createHash('sha1').update(img.data).digest('hex')}"`;
    reply
      .header('ETag', etag)
      .header('Cache-Control', 'private, no-cache')
      .header('Vary', 'Cookie')
      .header('X-Content-Type-Options', 'nosniff');
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply.header('Content-Type', img.contentType).send(img.data);
  });
};
