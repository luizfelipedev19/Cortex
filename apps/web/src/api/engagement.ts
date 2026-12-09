import type { AchievementsCheckResponse, AchievementsResponse, ActivityResponse, WeeklySummary } from '@cortex/shared';
import { apiFetch } from './client';

const base = '/api/v1';

export const getAchievements = (signal?: AbortSignal) =>
  apiFetch<AchievementsResponse>(`${base}/achievements`, { signal });
export const checkAchievements = () =>
  apiFetch<AchievementsCheckResponse>(`${base}/achievements/check`, { method: 'POST' });
export const getActivity = (days = 84, signal?: AbortSignal) =>
  apiFetch<ActivityResponse>(`${base}/stats/activity?days=${days}`, { signal });
export const getWeeklySummary = (signal?: AbortSignal) =>
  apiFetch<WeeklySummary>(`${base}/stats/weekly`, { signal });
