import type { CreateFolder, Folder, NoteSummary, UpdateFolder } from '@cortex/shared';
import { apiFetch } from './client';
import { listNotes } from './notes';
import { json } from './query';

const base = '/api/v1/folders';

export const listFolders = async (signal?: AbortSignal) =>
  (await apiFetch<{ items: Folder[] }>(base, { signal })).items;
export const createFolder = (body: CreateFolder) => apiFetch<Folder>(base, json('POST', body));
export const updateFolder = (id: string, body: UpdateFolder) =>
  apiFetch<Folder>(`${base}/${id}`, json('PATCH', body));
export const deleteFolder = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });

/** A listagem é paginada (máx. 100); a árvore precisa de todas as notas (só resumos, sem corpo). */
export async function listAllNotes(signal?: AbortSignal): Promise<NoteSummary[]> {
  const out: NoteSummary[] = [];
  for (let page = 1; page <= 100; page++) {
    const res = await listNotes({ page, pageSize: 100 }, signal);
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}
