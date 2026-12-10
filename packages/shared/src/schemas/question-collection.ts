import { z } from 'zod';

const nameSchema = z.string().trim().min(1).max(120);

export const questionCollectionSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Questões na coleção. */
  total: z.number().int(),
  /** Nunca respondidas. */
  unanswered: z.number().int(),
  attempts: z.number().int(),
  correct: z.number().int(),
});

export const questionCollectionsResponseSchema = z.object({
  items: z.array(questionCollectionSchema),
  /** Questões que ainda não estão em nenhuma coleção. */
  uncollected: z.number().int(),
  total: z.number().int(),
});

export const createQuestionCollectionSchema = z.object({ name: nameSchema });
export const updateQuestionCollectionSchema = z.object({ name: nameSchema });

export const BULK_MAX = 200;
export const bulkQuestionsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('move'), ids: z.array(z.uuid()).min(1).max(BULK_MAX), collectionId: z.uuid().nullable() }),
  z.object({ action: z.literal('delete'), ids: z.array(z.uuid()).min(1).max(BULK_MAX) }),
]);
export const bulkQuestionsResponseSchema = z.object({ affected: z.number().int() });

export type QuestionCollection = z.infer<typeof questionCollectionSchema>;
export type QuestionCollectionsResponse = z.infer<typeof questionCollectionsResponseSchema>;
export type BulkQuestions = z.infer<typeof bulkQuestionsSchema>;
