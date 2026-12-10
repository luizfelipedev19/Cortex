import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema, friendVisibilitySchema, friendsOverviewSchema, idParamSchema, sendFriendRequestSchema } from '@cortex/shared';
import { createFriendsService } from './service.js';

export const friendsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createFriendsService(app.prismaRoot, app.prisma);
  const err = errorResponseSchema;

  app.get('/friends', { schema: { response: { 200: friendsOverviewSchema } } }, async (req) => service.overview(req.user!.id));

  // Limite baixo: o código tem 32^8 combinações, mas ninguém deve poder testar códigos em massa.
  app.post(
    '/friends/requests',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: sendFriendRequestSchema, response: { 204: z.undefined(), 400: err, 404: err, 409: err, 429: err } },
    },
    async (req, reply) => {
      await service.sendRequest(req.user!.id, req.body.code);
      return reply.code(204).send();
    },
  );

  app.post(
    '/friends/requests/:id/accept',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err, 409: err } } },
    async (req, reply) => {
      await service.accept(req.user!.id, req.params.id);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/friends/:id',
    { schema: { params: idParamSchema, response: { 204: z.undefined(), 404: err } } },
    async (req, reply) => {
      await service.remove(req.user!.id, req.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/friends/code/regenerate',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } }, schema: { response: { 200: z.object({ code: z.string() }) } } },
    async (req) => ({ code: await service.regenerateCode(req.user!.id) }),
  );

  app.put(
    '/friends/visibility',
    { schema: { body: friendVisibilitySchema, response: { 204: z.undefined() } } },
    async (req, reply) => {
      await service.setVisibility(req.user!.id, req.body.visible);
      return reply.code(204).send();
    },
  );
};
