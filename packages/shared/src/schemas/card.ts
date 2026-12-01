import { z } from 'zod';
import { clozeNumbers, MAX_CLOZE_DELETIONS } from '../lib/cloze.js';
import { isoDate, paginated, paginationQuerySchema, tagsInputSchema } from './common.js';

export const cardStateSchema = z.enum(['new', 'review', 'suspended', 'archived']);
export const cardTypeSchema = z.enum(['basic', 'cloze', 'reversible']);
export const reviewVariantSchema = z.string().regex(/^(fwd|rev|c[1-9]\d{0,2})$/);

export type CardState = z.infer<typeof cardStateSchema>;
export type CardType = z.infer<typeof cardTypeSchema>;
export type ReviewVariant = z.infer<typeof reviewVariantSchema>;

const mdSchema = z.string().max(20_000);

export const createCardSchema = z
  .object({
    type: cardTypeSchema,
    frontMd: mdSchema,
    backMd: mdSchema.default(''),
    noteId: z.uuid().nullish(),
    topicId: z.uuid().nullish(),
    tags: tagsInputSchema.default([]),
  })
  .superRefine((c, ctx) => {
    if (c.type === 'cloze') {
      const count = clozeNumbers(c.frontMd).length;
      if (count === 0) {
        ctx.addIssue({ code: 'custom', path: ['frontMd'], message: 'cloze_without_deletions' });
      } else if (count > MAX_CLOZE_DELETIONS) {
        ctx.addIssue({ code: 'custom', path: ['frontMd'], message: 'too_many_cloze_deletions' });
      }
      return;
    }
    if (c.frontMd.trim() === '') {
      ctx.addIssue({ code: 'custom', path: ['frontMd'], message: 'empty_side' });
    }
    if (c.type === 'reversible' && c.backMd.trim() === '') {
      ctx.addIssue({ code: 'custom', path: ['backMd'], message: 'empty_side' });
    }
  });

// O tipo é imutável: se vier no PATCH, o service responde 400 type_immutable.
// O conteúdo é revalidado no service contra o tipo do card existente.
export const updateCardSchema = z
  .object({
    type: cardTypeSchema.optional(),
    frontMd: mdSchema.optional(),
    backMd: mdSchema.optional(),
    noteId: z.uuid().nullish(),
    topicId: z.uuid().nullish(),
    tags: tagsInputSchema.optional(),
  })
  .superRefine((c, ctx) => {
    if (c.type === 'cloze' && c.frontMd !== undefined && clozeNumbers(c.frontMd).length > MAX_CLOZE_DELETIONS) {
      ctx.addIssue({ code: 'custom', path: ['frontMd'], message: 'too_many_cloze_deletions' });
    }
  });

export const cardItemSchema = z.object({
  id: z.uuid(),
  variant: reviewVariantSchema,
  state: cardStateSchema,
  nextReview: isoDate,
});

export const cardSummarySchema = z.object({
  id: z.uuid(),
  type: cardTypeSchema,
  preview: z.string(),
  noteId: z.uuid().nullable(),
  topicId: z.uuid().nullable(),
  tags: z.array(z.string()),
  createdAt: isoDate,
  items: z.array(cardItemSchema),
});

export const cardDetailSchema = cardSummarySchema.extend({
  frontMd: z.string(),
  backMd: z.string(),
  updatedAt: isoDate,
});

export const cardsQuerySchema = paginationQuerySchema.extend({
  noteId: z.uuid().optional(),
  trackId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  tag: z.string().trim().min(1).max(64).optional(),
  type: cardTypeSchema.optional(),
  state: cardStateSchema.optional(),
});

export const cardsPageSchema = paginated(cardSummarySchema);

export const cardActionSchema = z.enum(['suspend', 'unsuspend', 'archive', 'unarchive', 'reset']);

export const cardReviewEntrySchema = z.object({
  reviewedAt: isoDate,
  variant: reviewVariantSchema,
  rating: z.number().int(),
  responseMs: z.number().int().nullable(),
  intervalBefore: z.number().int(),
  intervalAfter: z.number().int(),
});

export const cardReviewsPageSchema = paginated(cardReviewEntrySchema);

export type CreateCard = z.infer<typeof createCardSchema>;
export type UpdateCard = z.infer<typeof updateCardSchema>;
export type CardItem = z.infer<typeof cardItemSchema>;
export type CardSummary = z.infer<typeof cardSummarySchema>;
export type CardDetail = z.infer<typeof cardDetailSchema>;
export type CardsQuery = z.infer<typeof cardsQuerySchema>;
export type CardsPage = z.infer<typeof cardsPageSchema>;
export type CardAction = z.infer<typeof cardActionSchema>;
export type CardReviewEntry = z.infer<typeof cardReviewEntrySchema>;
export type CardReviewsPage = z.infer<typeof cardReviewsPageSchema>;
