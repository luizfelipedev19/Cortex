import type { GeneratePlan, GeneratePlanResponse, PlanItem } from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1';

export const listPlan = async (
  query: { trackId?: string; from: string; to: string },
  signal?: AbortSignal,
) => (await apiFetch<{ items: PlanItem[] }>(`${base}/plan${qs(query)}`, { signal })).items;
export const generatePlan = (trackId: string, body: GeneratePlan) =>
  apiFetch<GeneratePlanResponse>(`${base}/tracks/${trackId}/plan/generate`, json('POST', body));
export const clearPlan = (trackId: string) =>
  apiFetch<void>(`${base}/tracks/${trackId}/plan`, { method: 'DELETE' });
export const setPlanItemDone = (id: string, done: boolean) =>
  apiFetch<PlanItem>(`${base}/plan/${id}`, json('PATCH', { done }));
