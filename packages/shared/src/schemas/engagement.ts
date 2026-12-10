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
  xp: z.number().int(),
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

export const activityQuerySchema = z.object({ days: z.coerce.number().int().min(7).max(366).default(84) });

/** Tempo de estudo por dia (só dias com atividade), para o mapa de calor. */
export const activityResponseSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  items: z.array(z.object({ date: z.iso.date(), ms: z.number().int() })),
});

export const profileStatsSchema = z.object({
  memberSince: isoDate,
  studyMs: z.number().int(),
  reviews: z.number().int(),
  attempts: z.number().int(),
  correctAttempts: z.number().int(),
  examsFinished: z.number().int(),
  bestStreak: z.number().int(),
  xp: z.number().int(),
  achievementsUnlocked: z.number().int(),
  achievementsTotal: z.number().int(),
  /** Conquistas desbloqueadas mais recentes, para as medalhas do perfil. */
  recent: z.array(z.object({ code: z.string(), title: z.string(), tier: achievementTierSchema })),
});

export type ProfileStats = z.infer<typeof profileStatsSchema>;
export type Achievement = z.infer<typeof achievementSchema>;
export type ActivityResponse = z.infer<typeof activityResponseSchema>;
export type AchievementsResponse = z.infer<typeof achievementsResponseSchema>;
export type AchievementsCheckResponse = z.infer<typeof achievementsCheckResponseSchema>;
export type WeekStats = z.infer<typeof weekStats>;
export type WeeklySummary = z.infer<typeof weeklySummarySchema>;
