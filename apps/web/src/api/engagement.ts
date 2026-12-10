import type { Diagnosis, AchievementsCheckResponse, AchievementsResponse, ActivityResponse, Rewards, RoomLayout, WeeklySummary } from '@cortex/shared';
import { json } from './query';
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

export const getRewards = (signal?: AbortSignal) => apiFetch<Rewards>(`${base}/rewards`, { signal });
export const saveRoom = (room: RoomLayout) => apiFetch<Rewards>(`${base}/rewards/room`, json('PUT', { room }));

export const getDiagnosis = (signal?: AbortSignal) => apiFetch<Diagnosis>(`${base}/stats/diagnosis`, { signal });
