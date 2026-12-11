import { z } from 'zod';

export const roadmapLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export const ROADMAP_LEVEL_LABEL = { beginner: 'Iniciante', intermediate: 'Intermediário', advanced: 'Avançado' } as const;

export const roadmapTopicSchema = z.object({
  name: z.string().trim().min(1).max(160),
  minutes: z.number().int().min(15).max(600),
  goal: z.string().trim().max(240).optional(),
  /** Como estudar: tipo de material ou prática (nunca links). */
  how: z.string().trim().max(240).optional(),
});

export const roadmapSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  topics: z.array(roadmapTopicSchema).min(1).max(40),
});

/** Como o cronograma é montado: bloco diário paralelo, limite de temas por semana, semanas de revisão e entregável semanal. */
export const roadmapPrefsSchema = z.object({
  lane: z.object({ theme: z.string().trim().min(1).max(60), minutesPerDay: z.number().int().min(10).max(180) }).nullable().optional(),
  maxThemesPerWeek: z.number().int().min(1).max(8).nullable().optional(),
  reviewEveryWeeks: z.number().int().min(2).max(12).nullable().optional(),
  weeklyDeliverable: z.boolean().optional(),
});

export const roadmapStageSchema = z.object({
  title: z.string().trim().min(1).max(120),
  theme: z.string().trim().max(60).optional(),
  summary: z.string().trim().max(300).optional(),
  subjects: z.array(roadmapSubjectSchema).min(1).max(8),
});

/** Roadmap de estudos proposto pela IA: etapas em ordem, cada uma com assuntos e tópicos. */
export const roadmapSchema = z.object({
  title: z.string().trim().min(1).max(120),
  stages: z.array(roadmapStageSchema).min(1).max(40),
  /** Como o cronograma será montado (entendido do texto ou ajustado na tela). */
  prefs: roadmapPrefsSchema.optional(),
  /** Avisos de quem gerou (tempo curto para o escopo, tempos ajustados…). */
  notes: z.array(z.string().trim().max(300)).max(10).optional(),
});

const weekdaysSchema = z.array(z.number().int().min(0).max(6)).min(1).max(7);

export const generateRoadmapSchema = z.object({
  /** Assuntos livres, um por linha ou separados por vírgula. */
  subjects: z.string().trim().min(2).max(3000),
  /** Objetivo e contexto: "quero migrar para back-end", "tenho 3 meses", "já sei o básico"… */
  context: z.string().trim().max(6000).optional(),
  level: roadmapLevelSchema.default('beginner'),
  weeks: z.number().int().min(2).max(26).default(8),
  dailyMinutes: z.number().int().min(15).max(720),
  weekdays: weekdaysSchema.default([1, 2, 3, 4, 5]),
  /** Se omitido, o servidor entende as preferências do texto do contexto; se enviado (mesmo vazio), vale como está. */
  prefs: roadmapPrefsSchema.optional(),
});

export const applyRoadmapSchema = z.object({
  roadmap: roadmapSchema,
  dailyMinutes: z.number().int().min(15).max(720),
  weekdays: weekdaysSchema,
  /** Opcional: se informada, o cronograma não passa dessa data. */
  examDate: z.iso.date().nullable().optional(),
  /** Pula os feriados nacionais no cronograma. */
  skipHolidays: z.boolean().default(true),
});

export const applyRoadmapResponseSchema = z.object({
  trackId: z.uuid(),
  planItems: z.number().int(),
  endDate: z.string().nullable(),
  truncated: z.boolean(),
  /** Um tema por assunto, para gerar provas e exercícios direto dele. */
  subjects: z.array(z.object({ name: z.string(), topicId: z.uuid(), stage: z.string() })),
});

export type Roadmap = z.infer<typeof roadmapSchema>;
export type RoadmapPrefs = z.infer<typeof roadmapPrefsSchema>;
export type GenerateRoadmap = z.infer<typeof generateRoadmapSchema>;
export type ApplyRoadmap = z.infer<typeof applyRoadmapSchema>;
export type ApplyRoadmapResponse = z.infer<typeof applyRoadmapResponseSchema>;
