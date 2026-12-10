import type { BulkQuestions, QuestionCollection, QuestionCollectionsResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

export const listCollections = (signal?: AbortSignal) => apiFetch<QuestionCollectionsResponse>('/api/v1/question-collections', { signal });
export const createCollection = (name: string) => apiFetch<QuestionCollection>('/api/v1/question-collections', json('POST', { name }));
export const renameCollection = (id: string, name: string) => apiFetch<void>(`/api/v1/question-collections/${id}`, json('PATCH', { name }));
export const deleteCollection = (id: string) => apiFetch<void>(`/api/v1/question-collections/${id}`, { method: 'DELETE' });
export const bulkQuestions = (body: BulkQuestions) => apiFetch<{ affected: number }>('/api/v1/questions/bulk', json('POST', body));
