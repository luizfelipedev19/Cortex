import type {
  CreateExam,
  ExamAnswerSaved,
  ExamCardsBody,
  ExamCardsResult,
  ExamPlan,
  ExamQuestionView,
  ExamResult,
  ExamSession,
  ExamsPage,
  ExamsQuery,
  SaveExamAnswer,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1/exams';

export type CreateExamBody = Omit<CreateExam, 'dryRun'>;

/** dryRun: só calcula o plano, nada é criado. */
export const previewExam = (body: CreateExamBody) =>
  apiFetch<ExamPlan>(base, json('POST', { ...body, dryRun: true }));
// Reenviar o mesmo examId é seguro: o servidor devolve o mesmo exame.
export const createExam = (body: CreateExamBody) =>
  apiFetch<{ exam: ExamSession; plan: ExamPlan }>(base, json('POST', { ...body, dryRun: false }));

export const listExams = (query: Partial<ExamsQuery>, signal?: AbortSignal) =>
  apiFetch<ExamsPage>(`${base}${qs(query)}`, { signal });
export const getExam = (id: string, signal?: AbortSignal) =>
  apiFetch<ExamSession>(`${base}/${id}`, { signal });
export const getExamQuestion = (id: string, position: number, signal?: AbortSignal) =>
  apiFetch<ExamQuestionView>(`${base}/${id}/questions/${position}`, { signal });
// Substitui o estado inteiro do item; idempotente.
export const saveExamAnswer = (id: string, position: number, body: SaveExamAnswer) =>
  apiFetch<ExamAnswerSaved>(`${base}/${id}/questions/${position}`, json('PUT', body));
export const pauseExam = (id: string) =>
  apiFetch<ExamSession>(`${base}/${id}/pause`, { method: 'POST' });
export const resumeExam = (id: string) =>
  apiFetch<ExamSession>(`${base}/${id}/resume`, { method: 'POST' });
export const finishExam = (id: string) =>
  apiFetch<ExamResult>(`${base}/${id}/finish`, { method: 'POST' });
export const abandonExam = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
export const getExamResult = (id: string, signal?: AbortSignal) =>
  apiFetch<ExamResult>(`${base}/${id}/result`, { signal });
export const createExamCards = (id: string, body: ExamCardsBody = {}) =>
  apiFetch<ExamCardsResult>(`${base}/${id}/cards`, json('POST', body));
