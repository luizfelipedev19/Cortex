import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createDomainSchema,
  createTrackSchema,
  domainSchema,
  errorResponseSchema,
  idParamSchema,
  trackSchema,
  tracksResponseSchema,
  updateDomainSchema,
  updateTrackSchema,
} from '@cortex/shared';
import { createTracksService } from './service.js';

export const tracksRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createTracksService(app.prisma);
  const notFoundResponse = { 404: errorResponseSchema };
  const deleteResponse = { 204: z.undefined(), ...notFoundResponse };

  app.get('/tracks', { schema: { response: { 200: tracksResponseSchema } } }, () => service.list());

  app.post(
    '/tracks',
    { schema: { body: createTrackSchema, response: { 201: trackSchema } } },
    async (req, reply) => reply.code(201).send(await service.create(req.body)),
  );

  app.patch(
    '/tracks/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateTrackSchema,
        response: { 200: trackSchema, 400: errorResponseSchema, ...notFoundResponse },
      },
    },
    async (req) => service.update(req.params.id, req.body),
  );

  app.delete(
    '/tracks/:id',
    { schema: { params: idParamSchema, response: deleteResponse } },
    async (req, reply) => {
      await service.remove(req.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/tracks/:id/domains',
    {
      schema: {
        params: idParamSchema,
        body: createDomainSchema,
        response: { 201: domainSchema, ...notFoundResponse },
      },
    },
    async (req, reply) => reply.code(201).send(await service.createDomain(req.params.id, req.body)),
  );

  app.patch(
    '/domains/:id',
    {
      schema: {
        params: idParamSchema,
        body: updateDomainSchema,
        response: { 200: domainSchema, ...notFoundResponse },
      },
    },
    async (req) => service.updateDomain(req.params.id, req.body),
  );

  app.delete(
    '/domains/:id',
    { schema: { params: idParamSchema, response: deleteResponse } },
    async (req, reply) => {
      await service.removeDomain(req.params.id);
      return reply.code(204).send();
    },
  );
};
