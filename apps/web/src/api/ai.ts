import type {
  AiPlanItem,
  ExplainMistake,
  GenerateCards,
  GenerateCardsResponse,
  NoteChat,
  ApplyRoadmap,
  ApplyRoadmapResponse,
  GenerateRoadmap,
  Roadmap,
  AiSettings,
  GenerateAiPlan,
  GenerateAiPlanResponse,
  GenerateQuestions,
  GenerateQuestionsResponse,
  SaveAiSettings,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1';

export const getAiSettings = (signal?: AbortSignal) => apiFetch<AiSettings>(`${base}/ai/settings`, { signal });
export const saveAiSettings = (body: SaveAiSettings) => apiFetch<AiSettings>(`${base}/ai/settings`, json('PUT', body));
export const removeAiSettings = () => apiFetch<void>(`${base}/ai/settings`, { method: 'DELETE' });
export const listAiModels = () => apiFetch<{ models: string[] }>(`${base}/ai/models`);
export const generateRoadmap = (body: GenerateRoadmap) => apiFetch<Roadmap>(`${base}/ai/roadmap/generate`, json('POST', body));
export const applyRoadmap = (body: ApplyRoadmap) => apiFetch<ApplyRoadmapResponse>(`${base}/ai/roadmap/apply`, json('POST', body));
export const generateCards = (body: GenerateCards) =>
  apiFetch<GenerateCardsResponse>(`${base}/ai/cards/generate`, json('POST', body));
export const explainMistake = (questionId: string, body: ExplainMistake) =>
  apiFetch<{ explanationMd: string }>(`${base}/ai/questions/${questionId}/explain`, json('POST', body));
export const chatAboutQuestion = (questionId: string, messages: NoteChat['messages']) =>
  apiFetch<{ reply: string }>(`${base}/ai/questions/${questionId}/chat`, json('POST', { messages }));
export const chatAboutNote = (noteId: string, messages: NoteChat['messages']) =>
  apiFetch<{ reply: string }>(`${base}/ai/notes/${noteId}/chat`, json('POST', { messages }));
export const testAi = () => apiFetch<{ ok: boolean; message: string }>(`${base}/ai/test`, { method: 'POST' });

export const generateQuestions = (body: GenerateQuestions) =>
  apiFetch<GenerateQuestionsResponse>(`${base}/ai/questions/generate`, json('POST', body));

export const generateAiPlan = (trackId: string, body: GenerateAiPlan) =>
  apiFetch<GenerateAiPlanResponse>(`${base}/tracks/${trackId}/ai/plan/generate`, json('POST', body));
export const applyAiPlan = (trackId: string, items: AiPlanItem[]) =>
  apiFetch<{ saved: number }>(`${base}/tracks/${trackId}/ai/plan/apply`, json('POST', { items }));
