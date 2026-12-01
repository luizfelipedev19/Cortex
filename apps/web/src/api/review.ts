import type { AnswerBody, AnswerResponse, QueueResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

export const getQueue = (limit: number, signal?: AbortSignal) =>
  apiFetch<QueueResponse>(`/api/v1/review/queue${qs({ limit })}`, { signal });
export const answerItem = (itemId: string, body: AnswerBody) =>
  apiFetch<AnswerResponse>(`/api/v1/review/items/${itemId}/answer`, json('POST', body));
