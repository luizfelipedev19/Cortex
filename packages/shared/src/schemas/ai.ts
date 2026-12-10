import { z } from 'zod';
import { createCardSchema } from './card.js';
import { createQuestionSchema, difficultySchema } from './question.js';
import { planKindSchema } from './plan.js';

/** Como o provedor fala: a maioria (NVIDIA, OpenAI, Groq, Gemini, OpenRouter…) usa o formato compatível com a OpenAI. */
export const aiProtocolSchema = z.enum(['openai', 'anthropic']);
export type AiProtocol = z.infer<typeof aiProtocolSchema>;

export interface AiPreset {
  id: string;
  label: string;
  protocol: AiProtocol;
  baseUrl: string;
  model: string;
  /** Onde a pessoa consegue a chave. */
  keyUrl: string;
}

/** Atalhos que preenchem endereço e modelo; tudo pode ser editado, e "custom" aceita qualquer endereço HTTPS público. */
export const AI_PRESETS: readonly AiPreset[] = [
  { id: 'nvidia', label: 'NVIDIA (NIM, gratuito)', protocol: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', keyUrl: 'https://build.nvidia.com' },
  { id: 'openai', label: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', label: 'Anthropic (Claude)', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-haiku-5-5', keyUrl: 'https://console.anthropic.com' },
  { id: 'gemini', label: 'Google Gemini', protocol: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'groq', label: 'Groq', protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', keyUrl: 'https://console.groq.com/keys' },
  { id: 'openrouter', label: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'custom', label: 'Outro (endereço próprio)', protocol: 'openai', baseUrl: '', model: '', keyUrl: '' },
];

const baseUrlSchema = z
  .string()
  .trim()
  .max(300)
  // Só HTTPS, sem usuário/senha, parâmetros ou fragmento. O servidor ainda recusa endereços internos ao conectar.
  .regex(/^https:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/, 'invalid_base_url');

export const saveAiSettingsSchema = z.object({
  provider: z.string().trim().min(1).max(32),
  protocol: aiProtocolSchema,
  baseUrl: baseUrlSchema,
  model: z.string().trim().min(1).max(120),
  /** Limite de tokens da resposta; null = padrão de cada função. */
  maxTokens: z.number().int().min(256).max(200_000).nullable().default(null),
  /** Criatividade (0 a 2); null = padrão de cada função. */
  temperature: z.number().min(0).max(2).nullable().default(null),
  /** Omitida = mantém a chave já salva. */
  apiKey: z.string().trim().min(8).max(500).optional(),
});

export const aiSettingsSchema = z.object({
  configured: z.boolean(),
  provider: z.string().nullable(),
  protocol: aiProtocolSchema.nullable(),
  baseUrl: z.string().nullable(),
  model: z.string().nullable(),
  maxTokens: z.number().int().nullable(),
  temperature: z.number().nullable(),
  /** Só o final da chave (ex.: "••••a1b2"); a chave inteira nunca volta para o navegador. */
  keyHint: z.string().nullable(),
});

export const aiModelsResponseSchema = z.object({ models: z.array(z.string()) });

export const aiTestResponseSchema = z.object({ ok: z.boolean(), message: z.string() });

export const generateQuestionsSchema = z.object({
  theme: z.string().trim().min(2).max(200),
  count: z.number().int().min(1).max(10).default(5),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
  types: z.array(z.enum(['single', 'true_false'])).min(1).max(2).default(['single']),
  /** Anota a nota como base (o texto dela vai ao provedor de IA escolhido por você). */
  noteId: z.uuid().optional(),
  /** Enunciados já gerados nesta sessão: a IA não deve repeti-los (usado ao gerar em vários lotes). */
  avoid: z.array(z.string().max(300)).max(40).default([]),
});

export const generateQuestionsResponseSchema = z.object({
  drafts: z.array(createQuestionSchema),
  dropped: z.number().int(),
});

export const generateAiPlanSchema = z.object({
  dailyMinutes: z.number().int().min(15).max(720),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([0, 1, 2, 3, 4, 5, 6]),
  /** Pedidos livres: "mais revisão perto da prova", "domingo leve"… */
  notes: z.string().trim().max(500).optional(),
});

export const aiPlanItemSchema = z.object({
  date: z.iso.date(),
  kind: planKindSchema,
  topicId: z.uuid().nullable(),
  title: z.string().trim().min(1).max(300),
  minutes: z.number().int().min(5).max(720),
});

export const generateAiPlanResponseSchema = z.object({
  items: z.array(aiPlanItemSchema),
  dropped: z.number().int(),
});

export const applyAiPlanSchema = z.object({ items: z.array(aiPlanItemSchema).min(1).max(1000) });

export const generateCardsSchema = z.object({
  noteId: z.uuid(),
  count: z.number().int().min(3).max(15).default(8),
  /** Inclui lacunas ({{c1::resposta}}) além de pergunta e resposta. */
  cloze: z.boolean().default(true),
});

export const generateCardsResponseSchema = z.object({
  drafts: z.array(createCardSchema),
  dropped: z.number().int(),
});

export const explainMistakeSchema = z.object({
  selectedOptionIds: z.array(z.uuid()).max(10).optional(),
  textAnswer: z.string().max(5000).optional(),
});

export const explainMistakeResponseSchema = z.object({ explanationMd: z.string() });

export const noteChatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(12),
});

export const noteChatResponseSchema = z.object({ reply: z.string() });

export type GenerateCards = z.infer<typeof generateCardsSchema>;
export type GenerateCardsResponse = z.infer<typeof generateCardsResponseSchema>;
export type ExplainMistake = z.infer<typeof explainMistakeSchema>;
export type NoteChat = z.infer<typeof noteChatSchema>;
export type SaveAiSettings = z.infer<typeof saveAiSettingsSchema>;
export type AiSettings = z.infer<typeof aiSettingsSchema>;
export type GenerateQuestions = z.infer<typeof generateQuestionsSchema>;
export type GenerateQuestionsResponse = z.infer<typeof generateQuestionsResponseSchema>;
export type GenerateAiPlan = z.infer<typeof generateAiPlanSchema>;
export type AiPlanItem = z.infer<typeof aiPlanItemSchema>;
export type GenerateAiPlanResponse = z.infer<typeof generateAiPlanResponseSchema>;
// difficultySchema reexportado só para o tipo "mixed" do formulário
export type AiDifficulty = z.infer<typeof difficultySchema> | 'mixed';
