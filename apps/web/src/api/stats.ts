import type { ExamsEvolution, ProgressResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { qs } from './query';

const base = '/api/v1/stats/tracks';

export const getTrackProgress = (trackId: string, signal?: AbortSignal) =>
  apiFetch<ProgressResponse>(`${base}/${trackId}/progress`, { signal });
export const getExamsEvolution = (trackId: string, limit = 50, signal?: AbortSignal) =>
  apiFetch<ExamsEvolution>(`${base}/${trackId}/exams${qs({ limit })}`, { signal });
