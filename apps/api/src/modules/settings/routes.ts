import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponseSchema, settingsSchema } from '@cortex/shared';
import { createSettingsService } from './service.js';

// O fuso é validado no service para responder 400 {error:'invalid_timezone'} em vez do erro genérico do zod.
const patchBodySchema = z.object({
  dailyNewLimit: settingsSchema.shape.dailyNewLimit.optional(),
  dailyReviewLimit: settingsSchema.shape.dailyReviewLimit.optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  dailyStudyGoalMin: settingsSchema.shape.dailyStudyGoalMin.optional(),
  autoCardOnWrong: settingsSchema.shape.autoCardOnWrong.optional(),
  reminderEnabled: settingsSchema.shape.reminderEnabled.optional(),
  reminderTime: settingsSchema.shape.reminderTime.optional(),
});

export const settingsRoutes: FastifyPluginAsyncZod = async (app) => {
  const service = createSettingsService(app.prisma);

  app.get('/settings', { schema: { response: { 200: settingsSchema } } }, () => service.get());

  app.patch(
    '/settings',
    {
      schema: {
        body: patchBodySchema,
        response: { 200: settingsSchema, 400: errorResponseSchema },
      },
    },
    async (req) => service.update(req.body),
  );
};
