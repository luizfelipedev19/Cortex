import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { rewardsSchema, saveRoomSchema } from '@cortex/shared';
import { createRewardsService } from './service.js';

export const rewardsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createRewardsService(app.prisma);

  app.get('/rewards', { schema: { response: { 200: rewardsSchema } } }, () => service.get());

  app.put('/rewards/room', { schema: { body: saveRoomSchema, response: { 200: rewardsSchema } } }, (req) => service.saveRoom(req.body.room));
};
