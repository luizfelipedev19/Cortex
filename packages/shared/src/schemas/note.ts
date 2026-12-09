import { z } from 'zod';
import { isoDate, paginated, paginationQuerySchema, tagsInputSchema } from './common.js';

const titleSchema = z.string().trim().min(1).max(200);

export const noteSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  updatedAt: isoDate,
  topicIds: z.array(z.uuid()),
  tags: z.array(z.string()),
  folderId: z.uuid().nullable(),
  position: z.number().int(),
  pinned: z.boolean(),
});

export const noteSchema = noteSummarySchema.extend({
  bodyMd: z.string(),
  createdAt: isoDate,
  cardCount: z.number().int(),
});

export const notesQuerySchema = paginationQuerySchema.extend({
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  tag: z.string().trim().min(1).max(64).optional(),
  folderId: z.uuid().optional(),
  pinned: z.enum(['true']).optional(),
});

export const notesPageSchema = paginated(noteSummarySchema);

export const createNoteSchema = z.object({
  title: titleSchema,
  bodyMd: z.string().max(500_000),
  topicIds: z.array(z.uuid()).max(50).default([]),
  tags: tagsInputSchema.default([]),
  folderId: z.uuid().nullable().optional(),
  position: z.number().int().min(0).max(100_000).optional(),
});

export const updateNoteSchema = z.object({
  title: titleSchema.optional(),
  bodyMd: z.string().max(500_000).optional(),
  topicIds: z.array(z.uuid()).max(50).optional(),
  tags: tagsInputSchema.optional(),
  folderId: z.uuid().nullable().optional(),
  position: z.number().int().min(0).max(100_000).optional(),
  pinned: z.boolean().optional(),
});

export type NoteSummary = z.infer<typeof noteSummarySchema>;
export type Note = z.infer<typeof noteSchema>;
export type NotesQuery = z.infer<typeof notesQuerySchema>;
export type NotesPage = z.infer<typeof notesPageSchema>;
export type CreateNote = z.infer<typeof createNoteSchema>;
export type UpdateNote = z.infer<typeof updateNoteSchema>;
