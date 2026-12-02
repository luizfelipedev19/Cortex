import { z } from 'zod';
import { validateChoiceOptions } from '../lib/question-grade.js';
import { isoDate, tagsInputSchema } from './common.js';
import { difficultySchema, questionOptionInputSchema, questionTypeSchema } from './question.js';

// Item do JSON v1. `id` e `noteId` não entram: a importação sempre cria.
export const questionTransferItemSchema = z
  .object({
    type: questionTypeSchema,
    statementMd: z.string().min(1).max(20_000),
    options: z.array(questionOptionInputSchema).max(10).default([]),
    correctAnswer: z.boolean().nullish(),
    answerMd: z.string().max(20_000).nullish(),
    explanationMd: z.string().max(20_000).default(''),
    difficulty: difficultySchema.default('medium'),
    weight: z.number().int().min(1).max(100).default(1),
    topicId: z.uuid().nullish(),
    topic: z.string().max(1000).nullish(),
    source: z.string().max(200).nullish(),
    year: z.number().int().min(1900).max(2100).nullish(),
    tags: tagsInputSchema.default([]),
  })
  .superRefine((q, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (q.type === 'single' || q.type === 'multiple') {
      const code = validateChoiceOptions(q.type, q.options);
      if (code) fail('options', code);
    } else if (q.options.length > 0) {
      fail('options', 'invalid_options');
    }
    if (q.type === 'true_false' && typeof q.correctAnswer !== 'boolean') fail('correctAnswer', 'missing_correct_answer');
    if (q.type === 'essay' && !(q.answerMd && q.answerMd.length > 0)) fail('answerMd', 'missing_answer');
  });

export const questionsExportJsonSchema = z.object({
  version: z.literal(1),
  exportedAt: isoDate,
  questions: z.array(questionTransferItemSchema),
});

export const importRequestSchema = z.object({
  format: z.enum(['json', 'csv']),
  trackId: z.uuid(),
  content: z.string().max(5_000_000),
  dryRun: z.boolean().default(true),
});

export const importReportSchema = z.object({
  dryRun: z.boolean(),
  valid: z.boolean(),
  total: z.number().int(),
  created: z.number().int(),
  truncated: z.boolean(),
  errors: z.array(
    z.object({
      row: z.number().int(),
      field: z.string().nullable(),
      code: z.string(),
      message: z.string().nullable(),
    }),
  ),
  warnings: z.array(
    z.object({
      row: z.number().int(),
      code: z.enum(['duplicate_existing', 'duplicate_in_file']),
      questionId: z.uuid().nullable(),
    }),
  ),
  preview: z.array(
    z.object({
      row: z.number().int(),
      type: questionTypeSchema,
      preview: z.string(),
      topicId: z.uuid().nullable(),
      tags: z.array(z.string()),
    }),
  ),
});

export const exportQuerySchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  tag: z.string().trim().min(1).max(64).optional(),
  type: questionTypeSchema.optional(),
  delimiter: z.enum([',', ';']).default(','),
});

export type QuestionTransferItem = z.infer<typeof questionTransferItemSchema>;
export type QuestionsExportJson = z.infer<typeof questionsExportJsonSchema>;
export type ImportRequest = z.infer<typeof importRequestSchema>;
export type ImportReport = z.infer<typeof importReportSchema>;
export type ExportQuery = z.infer<typeof exportQuerySchema>;
