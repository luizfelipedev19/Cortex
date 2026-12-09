import { z } from 'zod';
import { isoDate } from './common.js';

export const achievementTierSchema = z.enum(['bronze', 'silver', 'gold']);

export const achievementSchema = z.object({
  code: z.string(),
  title: z.string(),
  description: z.string(),
  tier: achievementTierSchema,
  progress: z.number().int(),
  target: z.number().int(),
  unlockedAt: isoDate.nullable(),
});

export const achievementsResponseSchema = z.object({
  items: z.array(achievementSchema),
  unlocked: z.number().int(),
  total: z.number().int(),
});

export const achievementsCheckResponseSchema = z.object({
  newlyUnlocked: z.array(z.object({ code: z.string(), title: z.string(), tier: achievementTierSchema })),
});

const weekStats = z.object({
  studyMs: z.number().int(),
  reviews: z.number().int(),
  attempts: z.number().int(),
  correct: z.number().int(),
  exams: z.number().int(),
  planDone: z.number().int(),
  activeDays: z.number().int(),
});

export const weeklySummarySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  current: weekStats,
  previous: weekStats,
});

export type Achievement = z.infer<typeof achievementSchema>;
export type AchievementsResponse = z.infer<typeof achievementsResponseSchema>;
export type AchievementsCheckResponse = z.infer<typeof achievementsCheckResponseSchema>;
export type WeekStats = z.infer<typeof weekStats>;
export type WeeklySummary = z.infer<typeof weeklySummarySchema>;
