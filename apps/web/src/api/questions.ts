import type {
  AttemptResult,
  AttemptsPage,
  CreateAttempt,
  CreateQuestion,
  ExportQuery,
  ImportReport,
  ImportRequest,
  QuestionPractice,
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

export const getPractice = (id: string, signal?: AbortSignal) =>
  apiFetch<QuestionPractice>(`${base}/${id}/practice`, { signal });
// Reenviar o mesmo attemptId é seguro: o servidor responde de forma idempotente.
export const postAttempt = (id: string, body: CreateAttempt) =>
  apiFetch<AttemptResult>(`${base}/${id}/attempts`, json('POST', body));
export const listAttempts = (id: string, page: number, signal?: AbortSignal) =>
  apiFetch<AttemptsPage>(`${base}/${id}/attempts${qs({ page, pageSize: 10 })}`, { signal });
export const importQuestions = (body: ImportRequest) =>
  apiFetch<ImportReport>(`${base}/import`, json('POST', body));

/** URL do export para `<a href download>`: o cookie same-origin autentica, sem blob. */
export const exportUrl = (params: Partial<ExportQuery>) => `${base}/export${qs(params)}`;
