import { z } from 'zod';

export const diagnosisActionSchema = z.object({
  id: z.string(),
  tone: z.enum(['warn', 'ok', 'tip']),
  title: z.string(),
  detail: z.string(),
  href: z.string(),
});

export const diagnosisSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  actions: z.array(diagnosisActionSchema),
});

export type Diagnosis = z.infer<typeof diagnosisSchema>;
