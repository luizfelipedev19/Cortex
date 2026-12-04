import { z } from 'zod';
import { isoDate, paginated, paginationQuerySchema } from './common.js';

export const STUDY_SESSION_MIN_S = 60;
export const STUDY_SESSION_MAX_S = 43_200;

export const createStudySessionSchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  topicId: z.uuid().nullish(),
  startedAt: isoDate,
  durationS: z.number().int().min(STUDY_SESSION_MIN_S).max(STUDY_SESSION_MAX_S),
  note: z.string().trim().max(500).nullish(),
});

// from/to são dias locais (YYYY-MM-DD), comparados com study_day (inclusivos).
export const studySessionsQuerySchema = paginationQuerySchema.extend({
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const studySessionSchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  topicId: z.uuid().nullable(),
  startedAt: isoDate,
  durationS: z.number().int(),
  studyDay: z.iso.date(),
  note: z.string().nullable(),
  createdAt: isoDate,
});

export const studySessionsPageSchema = paginated(studySessionSchema);

export type CreateStudySession = z.infer<typeof createStudySessionSchema>;
export type StudySessionsQuery = z.infer<typeof studySessionsQuerySchema>;
export type StudySession = z.infer<typeof studySessionSchema>;
export type StudySessionsPage = z.infer<typeof studySessionsPageSchema>;
