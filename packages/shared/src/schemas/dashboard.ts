import { z } from 'zod';

export const dashboardTodaySchema = z.object({
  day: z.string(),
  pending: z.object({
    review: z.number().int(),
    new: z.number().int(),
    total: z.number().int(),
  }),
  studiedMs: z.number().int(),
  reviewsToday: z.number().int(),
  /** Questões respondidas e tarefas do plano concluídas hoje (alimentam as missões do dia). */
  attemptsToday: z.number().int(),
  planDoneToday: z.number().int(),
  /** XP total da conta (ver lib/xp). */
  xp: z.number().int(),
  streak: z.number().int(),
  studyGoal: z.object({
    targetMin: z.number().int(),
    doneMs: z.number().int(),
  }),
});

export type DashboardToday = z.infer<typeof dashboardTodaySchema>;
