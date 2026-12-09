import type { AchievementsCheckResponse, AchievementsResponse, WeeklySummary } from '@cortex/shared';
import { apiFetch } from './client';

const base = '/api/v1';

export const getAchievements = (signal?: AbortSignal) =>
  apiFetch<AchievementsResponse>(`${base}/achievements`, { signal });
export const checkAchievements = () =>
  apiFetch<AchievementsCheckResponse>(`${base}/achievements/check`, { method: 'POST' });
export const getWeeklySummary = (signal?: AbortSignal) =>
  apiFetch<WeeklySummary>(`${base}/stats/weekly`, { signal });
