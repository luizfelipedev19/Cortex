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
  GenerateExamPlan,
  ExamBlueprint,
  GenerateQuestionsResponse,
  SaveAiSettings,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1';

// Várias telas perguntam se há credencial de IA ao mesmo tempo: uma ida ao servidor atende todas por alguns segundos.
const SETTINGS_TTL_MS = 20_000;
let settingsCache: { at: number; promise: Promise<AiSettings> } | null = null;
export const invalidateAiSettings = () => {
  settingsCache = null;
};
// O `signal` é aceito só para manter a mesma assinatura das outras chamadas: a requisição é compartilhada e não deve ser cancelada por uma tela.
export const getAiSettings = (signal?: AbortSignal) => {
  void signal;
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) return settingsCache.promise;
  const promise = apiFetch<AiSettings>(`${base}/ai/settings`);
  settingsCache = { at: Date.now(), promise };
  // Falha não fica guardada: a próxima tela tenta de novo.
  promise.catch(() => {
    if (settingsCache?.promise === promise) settingsCache = null;
  });
  return promise;
};
export const saveAiSettings = async (body: SaveAiSettings) => {
  invalidateAiSettings();
  return apiFetch<AiSettings>(`${base}/ai/settings`, json('PUT', body));
};
export const removeAiSettings = async () => {
  invalidateAiSettings();
  return apiFetch<void>(`${base}/ai/settings`, { method: 'DELETE' });
};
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

export const generateExamPlan = (body: GenerateExamPlan) => apiFetch<ExamBlueprint>(`${base}/ai/exam/plan`, json('POST', body));
export const generateQuestions = (body: GenerateQuestions) =>
  apiFetch<GenerateQuestionsResponse>(`${base}/ai/questions/generate`, json('POST', body));

export const generateAiPlan = (trackId: string, body: GenerateAiPlan) =>
  apiFetch<GenerateAiPlanResponse>(`${base}/tracks/${trackId}/ai/plan/generate`, json('POST', body));
export const applyAiPlan = (trackId: string, items: AiPlanItem[]) =>
  apiFetch<{ saved: number }>(`${base}/tracks/${trackId}/ai/plan/apply`, json('POST', { items }));
