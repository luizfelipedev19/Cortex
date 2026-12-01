import { z } from 'zod';
import { cardStateSchema, cardTypeSchema, reviewVariantSchema } from './card.js';
import { isoDate } from './common.js';

export const ratingSchema = z.union([z.literal(1), z.literal(3), z.literal(4), z.literal(5)]);

export const queueQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(50),
});

export const queueItemSchema = z.object({
  itemId: z.uuid(),
  cardId: z.uuid(),
  variant: reviewVariantSchema,
  type: cardTypeSchema,
  state: cardStateSchema,
  frontMd: z.string(),
  backMd: z.string(),
});

export const queueResponseSchema = z.object({
  day: z.string(),
  counts: z.object({
    due: z.number().int(),
    new: z.number().int(),
    doneReview: z.number().int(),
    doneNew: z.number().int(),
    reviewLimit: z.number().int(),
    newLimit: z.number().int(),
  }),
  items: z.array(queueItemSchema),
});

export const itemIdParamSchema = z.object({ itemId: z.uuid() });

export const answerBodySchema = z.object({
  rating: ratingSchema,
  responseMs: z.number().int().min(0).max(3_600_000),
});

export const answerResponseSchema = z.object({
  item: z.object({
    id: z.uuid(),
    state: cardStateSchema,
    ease: z.number(),
    intervalDays: z.number().int(),
    repetitions: z.number().int(),
    nextReview: isoDate,
  }),
});

export type QueueQuery = z.infer<typeof queueQuerySchema>;
export type QueueItem = z.infer<typeof queueItemSchema>;
export type QueueResponse = z.infer<typeof queueResponseSchema>;
export type AnswerBody = z.infer<typeof answerBodySchema>;
export type AnswerResponse = z.infer<typeof answerResponseSchema>;
