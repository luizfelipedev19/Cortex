import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  aiModelsResponseSchema,
  explainMistakeResponseSchema,
  explainMistakeSchema,
  generateCardsResponseSchema,
  generateCardsSchema,
  noteChatResponseSchema,
  noteChatSchema,
  applyRoadmapResponseSchema,
  applyRoadmapSchema,
  generateRoadmapSchema,
  generateExamPlanSchema,
  examBlueprintSchema,
  roadmapSchema,
  aiSettingsSchema,
  aiTestResponseSchema,
  applyAiPlanSchema,
  errorResponseSchema,
  generateAiPlanResponseSchema,
  generateAiPlanSchema,
  generateQuestionsResponseSchema,
  generateQuestionsSchema,
  idParamSchema,
  saveAiSettingsSchema,
} from '@cortex/shared';
import type { Config } from '../../config.js';
import { createSecretBox } from '../../lib/secret-box.js';
import { createAiService } from './service.js';

export const aiRoutes: FastifyPluginAsyncZod<{ config: Config }> = async (app, { config }) => {
  const box = createSecretBox(config.AI_KEY_SECRET ?? config.SESSION_SECRET);
  const service = createAiService(app.prisma, box);
  const err = errorResponseSchema;
  // Chamadas ao provedor são lentas e custam cota da pessoa: limite baixo por IP.
  const heavy = { rateLimit: { max: 8, timeWindow: '1 minute' } };

  app.get('/ai/settings', { schema: { response: { 200: aiSettingsSchema } } }, async () => service.getSettings());

  app.put(
    '/ai/settings',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: saveAiSettingsSchema, response: { 200: aiSettingsSchema, 400: err } },
    },
    async (req) => service.saveSettings(req.body),
  );

  app.delete(
    '/ai/settings',
    { schema: { response: { 204: z.undefined() } } },
    async (_req, reply) => {
      await service.removeSettings();
      return reply.code(204).send();
    },
  );

  app.get(
    '/ai/models',
    { config: heavy, schema: { response: { 200: aiModelsResponseSchema, 400: err, 409: err, 502: err } } },
    async () => service.models(),
  );

  app.post(
    '/ai/test',
    { config: heavy, schema: { response: { 200: aiTestResponseSchema, 400: err, 409: err, 502: err, 504: err } } },
    async () => service.test(),
  );

  app.post(
    '/ai/exam/plan',
    {
      config: heavy,
      schema: { body: generateExamPlanSchema, response: { 200: examBlueprintSchema, 400: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.generateExamPlan(req.body),
  );

  app.post(
    '/ai/questions/generate',
    {
      config: heavy,
      schema: { body: generateQuestionsSchema, response: { 200: generateQuestionsResponseSchema, 400: err, 404: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.generateQuestions(req.body),
  );

  app.post(
    '/ai/cards/generate',
    {
      config: heavy,
      schema: { body: generateCardsSchema, response: { 200: generateCardsResponseSchema, 400: err, 404: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.generateCards(req.body),
  );

  app.post(
    '/ai/questions/:id/explain',
    {
      config: heavy,
      schema: { params: idParamSchema, body: explainMistakeSchema, response: { 200: explainMistakeResponseSchema, 404: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.explainMistake(req.params.id, req.body),
  );

  app.post(
    '/ai/questions/:id/chat',
    {
      config: heavy,
      schema: { params: idParamSchema, body: noteChatSchema, response: { 200: noteChatResponseSchema, 404: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.chatAboutQuestion(req.params.id, req.body),
  );

  app.post(
    '/ai/notes/:id/chat',
    {
      config: heavy,
      schema: { params: idParamSchema, body: noteChatSchema, response: { 200: noteChatResponseSchema, 404: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.chatAboutNote(req.params.id, req.body),
  );

  app.post(
    '/ai/roadmap/generate',
    {
      config: heavy,
      schema: { body: generateRoadmapSchema, response: { 200: roadmapSchema, 400: err, 409: err, 502: err, 504: err } },
    },
    async (req) => service.generateRoadmap(req.body),
  );

  app.post(
    '/ai/roadmap/apply',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: applyRoadmapSchema, response: { 200: applyRoadmapResponseSchema, 400: err } },
    },
    async (req) => service.applyRoadmap(req.body),
  );

  app.post(
    '/tracks/:id/ai/plan/generate',
    {
      config: heavy,
      schema: {
        params: idParamSchema,
        body: generateAiPlanSchema,
        response: { 200: generateAiPlanResponseSchema, 400: err, 404: err, 409: err, 502: err, 504: err },
      },
    },
    async (req) => service.generatePlan(req.params.id, req.body),
  );

  app.post(
    '/tracks/:id/ai/plan/apply',
    {
      schema: {
        params: idParamSchema,
        body: applyAiPlanSchema,
        response: { 200: z.object({ saved: z.number().int() }), 400: err, 404: err },
      },
    },
    async (req) => service.applyPlan(req.params.id, req.body.items),
  );
};
