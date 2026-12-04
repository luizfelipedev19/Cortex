import { z } from 'zod';
import { isoDate } from './common.js';
import { examModeSchema } from './exam.js';
import { topicStatusSchema } from './taxonomy.js';

const count = z.number().int().min(0);

export const progressQuestionStatsSchema = z.object({
  total: count,
  attempted: count,
  coveragePct: z.number(),
  attempts: count,
  correct: count,
  lastCorrect: count,
  accuracy: z.number().nullable(),
});

export const progressCardStatsSchema = z.object({
  total: count,
  reviewed: count,
  mature: count,
  maturePct: z.number(),
});

export const progressTrackSchema = z.object({
  examDate: z.iso.date().nullable(),
  daysToExam: z.number().int().nullable(),
  targetScore: z.number().int().nullable(),
  passScore: z.number().int(),
  lastScore: z
    .object({
      scaled: z.number().int(),
      pct: z.number(),
      passed: z.boolean(),
      scaleMin: z.number().int(),
      scaleMax: z.number().int(),
      finishedAt: isoDate,
    })
    .nullable(),
});

export const progressDomainSchema = z.object({
  domainId: z.uuid().nullable(),
  name: z.string(),
  weightPercent: z.number().int(),
  questions: count,
  cards: count,
});

export const progressTopicSchema = z.object({
  topicId: z.uuid(),
  parentId: z.uuid().nullable(),
  domainId: z.uuid().nullable(),
  name: z.string(),
  status: topicStatusSchema,
  autoStatus: topicStatusSchema,
  statusOverride: topicStatusSchema.nullable(),
  questions: progressQuestionStatsSchema,
  cards: progressCardStatsSchema,
  studyMs: count,
});

export const progressResponseSchema = z.object({
  track: progressTrackSchema,
  domains: z.array(progressDomainSchema),
  topics: z.array(progressTopicSchema),
  weakTopics: z.array(z.uuid()),
});

export const examsEvolutionQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const examEvolutionPointSchema = z.object({
  examId: z.uuid(),
  finishedAt: isoDate,
  mode: examModeSchema,
  questionCount: z.number().int(),
  pct: z.number(),
  scaled: z.number().int(),
  scaleMin: z.number().int(),
  scaleMax: z.number().int(),
  passScore: z.number().int(),
  passed: z.boolean(),
});

export const examsEvolutionSchema = z.object({ items: z.array(examEvolutionPointSchema) });

export type ProgressQuestionStats = z.infer<typeof progressQuestionStatsSchema>;
export type ProgressCardStats = z.infer<typeof progressCardStatsSchema>;
export type ProgressTrack = z.infer<typeof progressTrackSchema>;
export type ProgressDomain = z.infer<typeof progressDomainSchema>;
export type ProgressTopic = z.infer<typeof progressTopicSchema>;
export type ProgressResponse = z.infer<typeof progressResponseSchema>;
export type ExamsEvolutionQuery = z.infer<typeof examsEvolutionQuerySchema>;
export type ExamEvolutionPoint = z.infer<typeof examEvolutionPointSchema>;
export type ExamsEvolution = z.infer<typeof examsEvolutionSchema>;
