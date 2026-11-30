import { z } from 'zod';

export const cardStateSchema = z.enum(['new', 'review', 'suspended', 'archived']);
export const cardTypeSchema = z.enum(['basic', 'cloze', 'reversible']);

export type CardState = z.infer<typeof cardStateSchema>;
export type CardType = z.infer<typeof cardTypeSchema>;
