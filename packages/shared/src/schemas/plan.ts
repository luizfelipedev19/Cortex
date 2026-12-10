import { z } from 'zod';
import { isoDate } from './common.js';

export const planKindSchema = z.enum(['study', 'review', 'mock']);

export const planItemSchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  date: z.iso.date(),
  kind: planKindSchema,
  topicId: z.uuid().nullable(),
  title: z.string(),
  minutes: z.number().int(),
  doneAt: isoDate.nullable(),
});

export const planQuerySchema = z.object({
  trackId: z.uuid().optional(),
  from: z.iso.date(),
  to: z.iso.date(),
});

export const planResponseSchema = z.object({ items: z.array(planItemSchema) });

export const generatePlanSchema = z.object({
  dailyMinutes: z.number().int().min(15).max(720),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([0, 1, 2, 3, 4, 5, 6]),
});

export const generatePlanResponseSchema = z.object({
  items: z.array(planItemSchema),
  skippedTopics: z.number().int(),
  studyDays: z.number().int(),
  needsQuestions: z.boolean(),
});

export const updatePlanItemSchema = z.object({ done: z.boolean() });

export type PlanItem = z.infer<typeof planItemSchema>;
export type PlanQuery = z.infer<typeof planQuerySchema>;
export type GeneratePlan = z.infer<typeof generatePlanSchema>;
export type GeneratePlanResponse = z.infer<typeof generatePlanResponseSchema>;

/** O que apagar do cronograma de uma trilha: o pendente daqui para frente, só o atrasado ou tudo (inclusive o já feito). */
export const clearPlanQuerySchema = z.object({ scope: z.enum(['pending', 'overdue', 'all']).default('pending') });
export type ClearPlanScope = z.infer<typeof clearPlanQuerySchema>['scope'];

export const overdueSchema = z.object({ count: z.number().int(), minutes: z.number().int() });

export const rescheduleSchema = z.object({
  dailyMinutes: z.number().int().min(15).max(720).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
});

export const rescheduleResponseSchema = z.object({
  moved: z.number().int(),
  /** Não coube antes da data da prova da trilha. */
  unplaced: z.number().int(),
  endDate: z.string().nullable(),
});

export type Overdue = z.infer<typeof overdueSchema>;
export type Reschedule = z.infer<typeof rescheduleSchema>;
export type RescheduleResponse = z.infer<typeof rescheduleResponseSchema>;
