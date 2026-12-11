import { z } from 'zod';

export const AI_EXAM_MAX_QUESTIONS = 100;
export const AI_EXAM_MAX_SECTIONS = 12;

export const examSectionKindSchema = z.enum(['single', 'true_false', 'mixed']);

/** Pedido livre da pessoa: a IA devolve só o plano (seções, quantidades, tempo e nota), sem gerar questões. */
export const generateExamPlanSchema = z.object({
  prompt: z.string().trim().min(10).max(4000),
});

export const examBlueprintSectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  count: z.number().int().min(1).max(AI_EXAM_MAX_QUESTIONS),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']),
  /** Múltipla escolha, certo/errado ou os dois. */
  kind: examSectionKindSchema,
  /** O que cobrir de específico nesta seção. */
  focus: z.string().trim().max(300).optional(),
});

export const examBlueprintSchema = z.object({
  title: z.string().trim().min(1).max(120),
  durationMin: z.number().int().min(5).max(300),
  passPercent: z.number().int().min(1).max(100),
  sections: z.array(examBlueprintSectionSchema).min(1).max(AI_EXAM_MAX_SECTIONS),
  /** Avisos da IA para a pessoa (premissas assumidas, o que não coube…). */
  notes: z.array(z.string().trim().max(300)).max(5).optional(),
});

export type GenerateExamPlan = z.infer<typeof generateExamPlanSchema>;
export type ExamBlueprint = z.infer<typeof examBlueprintSchema>;
export type ExamBlueprintSection = z.infer<typeof examBlueprintSectionSchema>;
