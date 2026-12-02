import type {
  CreateQuestion,
  QuestionDetail,
  QuestionsPage,
  QuestionsQuery,
  UpdateQuestion,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1/questions';

export const listQuestions = (query: Partial<QuestionsQuery>, signal?: AbortSignal) =>
  apiFetch<QuestionsPage>(`${base}${qs(query)}`, { signal });
export const getQuestion = (id: string, signal?: AbortSignal) =>
  apiFetch<QuestionDetail>(`${base}/${id}`, { signal });
export const createQuestion = (body: CreateQuestion) =>
  apiFetch<QuestionDetail>(base, json('POST', body));
export const updateQuestion = (id: string, body: UpdateQuestion) =>
  apiFetch<QuestionDetail>(`${base}/${id}`, json('PATCH', body));
export const deleteQuestion = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
