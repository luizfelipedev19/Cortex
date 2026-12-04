import { z } from 'zod';
import { EXAM_MAX_QUESTIONS, EXAM_MAX_TIME_S } from '../lib/exam-clock.js';
import { isoDate, paginated, paginationQuerySchema } from './common.js';
import { difficultySchema, questionTypeSchema } from './question.js';

export const examModeSchema = z.enum(['custom', 'blueprint']);
export const examStatusSchema = z.enum(['in_progress', 'paused', 'finished', 'abandoned']);
export const examFinishReasonSchema = z.enum(['submitted', 'time_up']);

const questionCountSchema = z.number().int().min(1).max(EXAM_MAX_QUESTIONS);
const timeLimitSchema = z.number().int().min(60).max(EXAM_MAX_TIME_S).nullable();

export const createExamSchema = z
  .object({
    examId: z.uuid(),
    trackId: z.uuid(),
    mode: examModeSchema,
    questionCount: questionCountSchema,
    topicIds: z.array(z.uuid()).max(50).optional(),
    difficulties: z.array(difficultySchema).min(1).max(3).optional(),
    timeLimitS: timeLimitSchema,
    dryRun: z.boolean().default(false),
  })
  .superRefine((c, ctx) => {
    if (c.mode !== 'custom' && c.topicIds && c.topicIds.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['topicIds'], message: 'topics_not_allowed' });
    }
  });

export const examWarningSchema = z.object({
  code: z.enum(['domain_shortfall', 'total_shortfall', 'weights_not_100', 'excluded_without_domain']),
  domainId: z.uuid().optional(),
  requested: z.number().int().optional(),
  available: z.number().int().optional(),
  count: z.number().int().optional(),
});

export const examPlanDomainSchema = z.object({
  domainId: z.uuid().nullable(),
  name: z.string().nullable(),
  weightPercent: z.number().int(),
  requested: z.number().int(),
  allocated: z.number().int(),
  available: z.number().int(),
});

export const examPlanSchema = z.object({
  available: z.number().int(),
  requested: z.number().int(),
  total: z.number().int(),
  perDomain: z.array(examPlanDomainSchema),
  warnings: z.array(examWarningSchema),
});

export const examScoreBriefSchema = z.object({
  scaled: z.number().int(),
  pct: z.number(),
  passed: z.boolean(),
});

export const examSummarySchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  mode: examModeSchema,
  status: examStatusSchema,
  finishReason: examFinishReasonSchema.nullable(),
  questionCount: z.number().int(),
  answeredCount: z.number().int(),
  timeLimitS: z.number().int().nullable(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
  score: examScoreBriefSchema.nullable(),
});

export const examsQuerySchema = paginationQuerySchema.extend({
  trackId: z.uuid().optional(),
  status: z.enum(['active', 'finished', 'abandoned']).optional(),
});

export const examsPageSchema = paginated(examSummarySchema);

export const examClockSchema = z.object({
  elapsedMs: z.number().int(),
  remainingMs: z.number().int().nullable(),
  serverNow: isoDate,
});

export const examSessionItemSchema = z.object({
  position: z.number().int(),
  answered: z.boolean(),
  flagged: z.boolean(),
  changed: z.boolean(),
  deleted: z.boolean(),
});

export const examSessionSchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  mode: examModeSchema,
  status: examStatusSchema,
  finishReason: examFinishReasonSchema.nullable(),
  timeLimitS: z.number().int().nullable(),
  startedAt: isoDate,
  clock: examClockSchema,
  questionCount: z.number().int(),
  items: z.array(examSessionItemSchema),
});

const examQuestionBase = z.object({
  position: z.number().int(),
  questionId: z.uuid(),
  type: questionTypeSchema,
  statementMd: z.string(),
  options: z.array(z.object({ id: z.uuid(), textMd: z.string() })),
  selectCount: z.number().int().nullable(),
  selectedOptionIds: z.array(z.uuid()),
  flagged: z.boolean(),
  changed: z.boolean(),
  deleted: z.boolean(),
});

// Schemas distintos de propósito: o ramo em andamento não declara (e portanto o serializer
// descarta) isCorrect/correctOptionIds/explanationMd.
export const examQuestionInProgressSchema = examQuestionBase.extend({
  revealed: z.literal(false),
});

export const examQuestionRevealedSchema = examQuestionBase.extend({
  revealed: z.literal(true),
  correction: z.object({
    isCorrect: z.boolean(),
    correctOptionIds: z.array(z.uuid()),
    explanationMd: z.string(),
  }),
});

export const examQuestionViewSchema = z.discriminatedUnion('revealed', [
  examQuestionInProgressSchema,
  examQuestionRevealedSchema,
]);

export const saveExamAnswerSchema = z.object({
  selectedOptionIds: z
    .array(z.uuid())
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'invalid_selection' }),
  flagged: z.boolean(),
});

export const examAnswerSavedSchema = z.object({
  position: z.number().int(),
  answered: z.boolean(),
  flagged: z.boolean(),
  clock: examClockSchema,
});

export const examResultSchema = z.object({
  exam: examSummarySchema,
  score: z.object({
    earnedWeight: z.number().int(),
    totalWeight: z.number().int(),
    pct: z.number(),
    scaled: z.number().int(),
    passed: z.boolean(),
    scale: z.object({ min: z.number().int(), max: z.number().int(), pass: z.number().int() }),
  }),
  byDomain: z.array(
    z.object({
      domainId: z.uuid().nullable(),
      name: z.string().nullable(),
      total: z.number().int(),
      correct: z.number().int(),
      earnedWeight: z.number().int(),
      totalWeight: z.number().int(),
      pct: z.number(),
    }),
  ),
  items: z.array(
    z.object({
      position: z.number().int(),
      questionId: z.uuid(),
      type: questionTypeSchema,
      preview: z.string(),
      domainName: z.string().nullable(),
      weight: z.number().int(),
      answered: z.boolean(),
      isCorrect: z.boolean(),
      flagged: z.boolean(),
      cardId: z.uuid().nullable(),
    }),
  ),
});

export const examCardsBodySchema = z.object({
  positions: z.array(z.number().int().min(0)).max(EXAM_MAX_QUESTIONS).optional(),
});

export const examCardsResultSchema = z.object({
  created: z.number().int(),
  skipped: z.array(
    z.object({ position: z.number().int(), reason: z.enum(['already_created', 'too_long']) }),
  ),
  cardIds: z.array(z.uuid()),
});

export const examPositionParamSchema = z.object({
  id: z.uuid(),
  position: z.coerce.number().int().min(0),
});

export type ExamMode = z.infer<typeof examModeSchema>;
export type ExamStatusValue = z.infer<typeof examStatusSchema>;
export type ExamFinishReason = z.infer<typeof examFinishReasonSchema>;
export type CreateExam = z.infer<typeof createExamSchema>;
export type ExamWarning = z.infer<typeof examWarningSchema>;
export type ExamPlan = z.infer<typeof examPlanSchema>;
export type ExamSummary = z.infer<typeof examSummarySchema>;
export type ExamsQuery = z.infer<typeof examsQuerySchema>;
export type ExamsPage = z.infer<typeof examsPageSchema>;
export type ExamClock = z.infer<typeof examClockSchema>;
export type ExamSession = z.infer<typeof examSessionSchema>;
export type ExamQuestionView = z.infer<typeof examQuestionViewSchema>;
export type SaveExamAnswer = z.infer<typeof saveExamAnswerSchema>;
export type ExamAnswerSaved = z.infer<typeof examAnswerSavedSchema>;
export type ExamResult = z.infer<typeof examResultSchema>;
export type ExamCardsBody = z.infer<typeof examCardsBodySchema>;
export type ExamCardsResult = z.infer<typeof examCardsResultSchema>;
export type ExamPositionParam = z.infer<typeof examPositionParamSchema>;
