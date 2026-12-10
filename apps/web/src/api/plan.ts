import type { ClearPlanScope, GeneratePlan, GeneratePlanResponse, Overdue, PlanItem, Reschedule, RescheduleResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1';

export const listPlan = async (
  query: { trackId?: string; from: string; to: string },
  signal?: AbortSignal,
) => (await apiFetch<{ items: PlanItem[] }>(`${base}/plan${qs(query)}`, { signal })).items;
export const generatePlan = (trackId: string, body: GeneratePlan) =>
  apiFetch<GeneratePlanResponse>(`${base}/tracks/${trackId}/plan/generate`, json('POST', body));
export const clearPlan = (trackId: string, scope: ClearPlanScope = 'pending') =>
  apiFetch<void>(`${base}/tracks/${trackId}/plan?scope=${scope}`, { method: 'DELETE' });
export const deletePlanItem = (id: string) => apiFetch<void>(`${base}/plan/${id}`, { method: 'DELETE' });
export const clearOverdue = () => apiFetch<{ removed: number }>(`${base}/plan/overdue`, { method: 'DELETE' });
export const getOverdue = (signal?: AbortSignal) => apiFetch<Overdue>(`${base}/plan/overdue`, { signal });
export const rescheduleOverdue = (body: Reschedule) => apiFetch<RescheduleResponse>(`${base}/plan/reschedule`, json('POST', body));
export const setPlanItemDone = (id: string, done: boolean) =>
  apiFetch<PlanItem>(`${base}/plan/${id}`, json('PATCH', { done }));
