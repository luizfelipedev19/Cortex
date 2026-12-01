import type { Settings, UpdateSettings } from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

export const getSettings = (signal?: AbortSignal) =>
  apiFetch<Settings>('/api/v1/settings', { signal });
export const updateSettings = (body: UpdateSettings) =>
  apiFetch<Settings>('/api/v1/settings', json('PATCH', body));
