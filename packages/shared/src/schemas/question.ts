import { z } from 'zod';
import { validateChoiceOptions } from '../lib/question-grade.js';
import { isoDate, paginated, paginationQuerySchema, tagsInputSchema } from './common.js';

export const questionTypeSchema = z.enum(['single', 'multiple', 'true_false', 'essay']);
export const difficultySchema = z.enum(['easy', 'medium', 'hard']);

export type QuestionType = z.infer<typeof questionTypeSchema>;
export type Difficulty = z.infer<typeof difficultySchema>;

export const questionOptionInputSchema = z.object({
  textMd: z.string().min(1).max(4000),
  isCorrect: z.boolean(),
});

const statementSchema = z.string().min(1).max(20_000);
const mdSchema = z.string().max(20_000);

const baseShape = {
  statementMd: statementSchema,
  explanationMd: mdSchema.default(''),
  difficulty: difficultySchema.default('medium'),
  weight: z.number().int().min(1).max(100).default(1),
  topicId: z.uuid().nullish(),
  noteId: z.uuid().nullish(),
  source: z.string().max(200).nullish(),
  year: z.number().int().min(1900).max(2100).nullish(),
  tags: tagsInputSchema.default([]),
};

const choiceShape = { ...baseShape, options: z.array(questionOptionInputSchema).min(2).max(10) };

const checkOptions = (
  type: 'single' | 'multiple',
  c: { options: { isCorrect: boolean }[] },
  ctx: z.RefinementCtx,
) => {
  const code = validateChoiceOptions(type, c.options);
  if (code) ctx.addIssue({ code: 'custom', path: ['options'], message: code });
};

export const createQuestionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('single'), ...choiceShape }).superRefine((c, ctx) => checkOptions('single', c, ctx)),
  z.object({ type: z.literal('multiple'), ...choiceShape }).superRefine((c, ctx) => checkOptions('multiple', c, ctx)),
  z.object({ type: z.literal('true_false'), ...baseShape, correctAnswer: z.boolean() }),
  z.object({ type: z.literal('essay'), ...baseShape, answerMd: z.string().min(1).max(20_000) }),
]);

// O tipo é imutável: se diferente do atual, o service responde 400 type_immutable.
// O conteúdo é revalidado no service contra o tipo existente.
export const updateQuestionSchema = z.object({
  type: questionTypeSchema.optional(),
  statementMd: statementSchema.optional(),
  explanationMd: mdSchema.optional(),
  difficulty: difficultySchema.optional(),
  weight: baseShape.weight.optional(),
  topicId: baseShape.topicId,
  noteId: baseShape.noteId,
  source: baseShape.source,
  year: baseShape.year,
  tags: tagsInputSchema.optional(),
  options: z.array(questionOptionInputSchema.extend({ id: z.uuid().optional() })).min(2).max(10).optional(),
  correctAnswer: z.boolean().optional(),
  answerMd: z.string().min(1).max(20_000).optional(),
});

export const questionStatsSchema = z.object({
  attempts: z.number().int(),
  correct: z.number().int(),
  lastAttemptAt: isoDate.nullable(),
});

export const questionSummarySchema = z.object({
  id: z.uuid(),
  type: questionTypeSchema,
  preview: z.string(),
  difficulty: difficultySchema,
  weight: z.number().int(),
  topicId: z.uuid().nullable(),
  noteId: z.uuid().nullable(),
  collectionId: z.uuid().nullable(),
  source: z.string().nullable(),
  year: z.number().int().nullable(),
  tags: z.array(z.string()),
  createdAt: isoDate,
  updatedAt: isoDate,
  stats: questionStatsSchema,
});

export const questionOptionSchema = z.object({
  id: z.uuid(),
  position: z.number().int(),
  textMd: z.string(),
  isCorrect: z.boolean(),
});

export const questionDetailSchema = questionSummarySchema.extend({
  statementMd: z.string(),
  explanationMd: z.string(),
  answerMd: z.string().nullable(),
  version: z.number().int(),
  options: z.array(questionOptionSchema),
});

export const questionPracticeSchema = z.object({
  id: z.uuid(),
  type: questionTypeSchema,
  version: z.number().int(),
  statementMd: z.string(),
  options: z.array(questionOptionSchema.omit({ isCorrect: true })),
  selectCount: z.number().int().nullable(),
  topicId: z.uuid().nullable(),
  tags: z.array(z.string()),
});

export const questionStatusSchema = z.enum(['unanswered', 'missed', 'ai']);

export const questionsQuerySchema = paginationQuerySchema.extend({
  /** Uma coleção, ou "none" para as que não estão em nenhuma. */
  collectionId: z.union([z.uuid(), z.literal('none')]).optional(),
  /** Busca no texto da questão. */
  q: z.string().trim().min(1).max(100).optional(),
  /** Nunca respondidas, já erradas ou geradas por IA. */
  status: questionStatusSchema.optional(),
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  noteId: z.uuid().optional(),
  tag: z.string().trim().min(1).max(64).optional(),
  type: questionTypeSchema.optional(),
  difficulty: difficultySchema.optional(),
});

export const questionsPageSchema = paginated(questionSummarySchema);

export const createAttemptSchema = z.object({
  attemptId: z.uuid(),
  version: z.number().int().min(1),
  selectedOptionIds: z
    .array(z.uuid())
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'invalid_selection' })
    .optional(),
  textAnswer: z.string().max(20_000).optional(),
  selfAssessment: z.boolean().optional(),
  responseMs: z.number().int().min(0).max(3_600_000),
});

export const attemptEntrySchema = z.object({
  id: z.uuid(),
  answeredAt: isoDate,
  isCorrect: z.boolean(),
  selectedOptionIds: z.array(z.uuid()).nullable(),
  responseMs: z.number().int().nullable(),
  questionVersion: z.number().int(),
  outdated: z.boolean(),
});

export const attemptResultSchema = z.object({
  attempt: attemptEntrySchema,
  correction: z.object({
    isCorrect: z.boolean(),
    correctOptionIds: z.array(z.uuid()),
    explanationMd: z.string(),
    answerMd: z.string().nullable(),
  }),
  /** Um card de revisão foi criado a partir deste erro. */
  errorCardCreated: z.boolean().default(false),
});

export const attemptsPageSchema = paginated(attemptEntrySchema);

export type QuestionOptionInput = z.infer<typeof questionOptionInputSchema>;
export type CreateQuestion = z.infer<typeof createQuestionSchema>;
export type UpdateQuestion = z.infer<typeof updateQuestionSchema>;
export type QuestionSummary = z.infer<typeof questionSummarySchema>;
export type QuestionOption = z.infer<typeof questionOptionSchema>;
export type QuestionDetail = z.infer<typeof questionDetailSchema>;
export type QuestionPractice = z.infer<typeof questionPracticeSchema>;
export type QuestionsQuery = z.infer<typeof questionsQuerySchema>;
export type QuestionsPage = z.infer<typeof questionsPageSchema>;
export type CreateAttempt = z.infer<typeof createAttemptSchema>;
export type AttemptEntry = z.infer<typeof attemptEntrySchema>;
export type AttemptResult = z.infer<typeof attemptResultSchema>;
export type AttemptsPage = z.infer<typeof attemptsPageSchema>;
