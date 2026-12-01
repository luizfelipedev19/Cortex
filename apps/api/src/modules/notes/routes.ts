import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createNoteSchema,
  errorResponseSchema,
  idParamSchema,
  noteSchema,
  notesPageSchema,
  notesQuerySchema,
  updateNoteSchema,
} from '@cortex/shared';
import { createNotesService } from './service.js';

export const notesRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createNotesService(app.prisma);
  const errors = { 400: errorResponseSchema, 404: errorResponseSchema };

  app.get(
    '/notes',
    { schema: { querystring: notesQuerySchema, response: { 200: notesPageSchema } } },
    async (req) => service.list(req.query),
  );

  app.get(
    '/notes/:id',
    { schema: { params: idParamSchema, response: { 200: noteSchema, 404: errorResponseSchema } } },
    async (req) => service.get(req.params.id),
  );

  app.post(
    '/notes',
    { schema: { body: createNoteSchema, response: { 201: noteSchema, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/notes/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateNoteSchema,
        response: { 200: noteSchema, ...errors },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/notes/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: errorResponseSchema } } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );
};
