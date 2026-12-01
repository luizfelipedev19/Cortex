import type { CreateNote, Note, NotesPage, NotesQuery, UpdateNote } from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1/notes';

export const listNotes = (query: Partial<NotesQuery>, signal?: AbortSignal) =>
  apiFetch<NotesPage>(`${base}${qs(query)}`, { signal });
export const getNote = (id: string, signal?: AbortSignal) =>
  apiFetch<Note>(`${base}/${id}`, { signal });
export const createNote = (body: CreateNote) => apiFetch<Note>(base, json('POST', body));
export const updateNote = (id: string, body: UpdateNote) =>
  apiFetch<Note>(`${base}/${id}`, json('PATCH', body));
export const deleteNote = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
