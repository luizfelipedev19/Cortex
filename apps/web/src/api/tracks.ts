import type {
  CreateDomain,
  CreateTrack,
  Domain,
  Track,
  TracksResponse,
  UpdateDomain,
  UpdateTrack,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1';

export const listTracks = (signal?: AbortSignal) =>
  apiFetch<TracksResponse>(`${base}/tracks`, { signal });
export const createTrack = (body: CreateTrack) =>
  apiFetch<Track>(`${base}/tracks`, json('POST', body));
export const updateTrack = (id: string, body: UpdateTrack) =>
  apiFetch<Track>(`${base}/tracks/${id}`, json('PATCH', body));
export const deleteTrack = (id: string) =>
  apiFetch<void>(`${base}/tracks/${id}`, { method: 'DELETE' });

export const createDomain = (trackId: string, body: CreateDomain) =>
  apiFetch<Domain>(`${base}/tracks/${trackId}/domains`, json('POST', body));
export const updateDomain = (id: string, body: UpdateDomain) =>
  apiFetch<Domain>(`${base}/domains/${id}`, json('PATCH', body));
export const deleteDomain = (id: string) =>
  apiFetch<void>(`${base}/domains/${id}`, { method: 'DELETE' });
