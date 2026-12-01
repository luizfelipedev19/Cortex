import { z } from 'zod';
import { isoDate } from './common.js';

const nameSchema = z.string().trim().min(1).max(200);

export const domainSchema = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  name: z.string(),
  weightPercent: z.number().int().min(0).max(100),
  position: z.number().int(),
});

export const trackSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  domains: z.array(domainSchema),
  weightTotal: z.number().int(),
  createdAt: isoDate,
  updatedAt: isoDate,
});

export const tracksResponseSchema = z.object({ items: z.array(trackSchema) });

export const createTrackSchema = z.object({
  name: nameSchema,
  description: z.string().trim().max(2000).nullish(),
});
export const updateTrackSchema = createTrackSchema.partial();

export const createDomainSchema = z.object({
  name: nameSchema,
  weightPercent: z.number().int().min(0).max(100),
});
export const updateDomainSchema = createDomainSchema.partial();

export const topicSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  domainId: z.uuid().nullable(),
  name: z.string(),
  position: z.number().int(),
});
export const topicsResponseSchema = z.object({ items: z.array(topicSchema) });

export const createTopicSchema = z.object({
  trackId: z.uuid(),
  domainId: z.uuid().nullish(),
  parentId: z.uuid().nullish(),
  name: nameSchema,
});
export const updateTopicSchema = z.object({
  domainId: z.uuid().nullish(),
  parentId: z.uuid().nullish(),
  name: nameSchema.optional(),
  position: z.number().int().min(0).optional(),
});

export const tagSchema = z.object({ id: z.uuid(), name: z.string() });
export const tagsQuerySchema = z.object({ q: z.string().trim().max(64).optional() });
export const tagsResponseSchema = z.object({ items: z.array(tagSchema) });

export type Domain = z.infer<typeof domainSchema>;
export type Track = z.infer<typeof trackSchema>;
export type TracksResponse = z.infer<typeof tracksResponseSchema>;
export type CreateTrack = z.infer<typeof createTrackSchema>;
export type UpdateTrack = z.infer<typeof updateTrackSchema>;
export type CreateDomain = z.infer<typeof createDomainSchema>;
export type UpdateDomain = z.infer<typeof updateDomainSchema>;
export type Topic = z.infer<typeof topicSchema>;
export type TopicsResponse = z.infer<typeof topicsResponseSchema>;
export type CreateTopic = z.infer<typeof createTopicSchema>;
export type UpdateTopic = z.infer<typeof updateTopicSchema>;
export type Tag = z.infer<typeof tagSchema>;
export type TagsQuery = z.infer<typeof tagsQuerySchema>;
export type TagsResponse = z.infer<typeof tagsResponseSchema>;
