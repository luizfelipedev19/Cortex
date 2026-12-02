import { z } from 'zod';
import { isoDate, paginationQuerySchema } from './common.js';

export const searchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(2).max(100),
  type: z.enum(['all', 'note', 'card', 'question']).default('all'),
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  tag: z.string().trim().min(1).max(64).optional(),
});

export const searchResultSchema = z.object({
  kind: z.enum(['note', 'card', 'question']),
  id: z.uuid(),
  title: z.string(),
  snippet: z.string(),
  updatedAt: isoDate,
});

export const searchResponseSchema = z.object({
  items: z.array(searchResultSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  hasMore: z.boolean(),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type SearchResult = z.infer<typeof searchResultSchema>;
export type SearchResponse = z.infer<typeof searchResponseSchema>;
