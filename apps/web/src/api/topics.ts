import type { CreateTopic, Topic, TopicsResponse, UpdateTopic } from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1';

export const listTopics = (trackId: string, signal?: AbortSignal) =>
  apiFetch<TopicsResponse>(`${base}/tracks/${trackId}/topics`, { signal });
export const createTopic = (body: CreateTopic) =>
  apiFetch<Topic>(`${base}/topics`, json('POST', body));
export const updateTopic = (id: string, body: UpdateTopic) =>
  apiFetch<Topic>(`${base}/topics/${id}`, json('PATCH', body));
export const deleteTopic = (id: string) =>
  apiFetch<void>(`${base}/topics/${id}`, { method: 'DELETE' });
