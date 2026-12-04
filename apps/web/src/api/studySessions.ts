import type { CreateStudySession, StudySession, StudySessionsPage, StudySessionsQuery } from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1/study-sessions';

// Reenviar o mesmo id é seguro: o servidor devolve a sessão já gravada (200).
export const createStudySession = (body: CreateStudySession) =>
  apiFetch<StudySession>(base, json('POST', body));
export const listStudySessions = (query: Partial<StudySessionsQuery>, signal?: AbortSignal) =>
  apiFetch<StudySessionsPage>(`${base}${qs(query)}`, { signal });
export const deleteStudySession = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
