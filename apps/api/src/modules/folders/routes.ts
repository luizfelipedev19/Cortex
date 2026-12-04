import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createFolderSchema,
  errorResponseSchema,
  folderSchema,
  foldersResponseSchema,
  idParamSchema,
  updateFolderSchema,
} from '@cortex/shared';
import { createFoldersService } from './service.js';

export const foldersRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createFoldersService(app.prisma);
  const errors = { 400: errorResponseSchema, 404: errorResponseSchema };

  app.get('/folders', { schema: { response: { 200: foldersResponseSchema } } }, async () => ({
    items: await service.list(),
  }));

  app.post(
    '/folders',
    { schema: { body: createFolderSchema, response: { 201: folderSchema, 400: errorResponseSchema } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/folders/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateFolderSchema,
        response: { 200: folderSchema, ...errors },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/folders/:id',
    {
      schema: {
        params: idParamSchema,
        response: { 204: z.undefined(), 404: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );
};
