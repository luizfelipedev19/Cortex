import { z } from 'zod';

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimezone, { message: 'invalid_timezone' });

export const settingsSchema = z.object({
  dailyNewLimit: z.number().int().min(0).max(9999),
  dailyReviewLimit: z.number().int().min(0).max(99999),
  timezone: timezoneSchema,
  dailyStudyGoalMin: z.number().int().min(0).max(1440),
  /** Criar um card automaticamente quando a resposta a uma questão estiver errada. */
  autoCardOnWrong: z.boolean(),
});

export const updateSettingsSchema = settingsSchema.partial();

export type Settings = z.infer<typeof settingsSchema>;
export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  dailyNewLimit: 20,
  dailyReviewLimit: 200,
  timezone: 'America/Sao_Paulo',
  dailyStudyGoalMin: 0,
  autoCardOnWrong: true,
};
