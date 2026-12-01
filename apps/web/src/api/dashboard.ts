import type { DashboardToday } from '@cortex/shared';
import { apiFetch } from './client';

export const getDashboardToday = (signal?: AbortSignal) =>
  apiFetch<DashboardToday>('/api/v1/dashboard/today', { signal });
