import {
  clozeFront,
  clozeNumbers,
  type CardAction,
  type CardDetail,
  type CardReviewsPage,
  type CardsPage,
  type CardsQuery,
  type CardSummary,
  type CardType,
  type CreateCard,
  type UpdateCard,
} from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { resolveTopicIdSets } from '../../lib/topic-scope.js';
import { normalizeTagName } from '../tags/repository.js';
import { createCardsRepository } from './repository.js';

type Repo = ReturnType<typeof createCardsRepository>;
type SummaryRow = Awaited<ReturnType<Repo['list']>>['items'][number];
type DetailRow = NonNullable<Awaited<ReturnType<Repo['findById']>>>;

const PREVIEW_LEN = 160;

// Texto puro e curto do front, para listagens (sem markdown).
export function buildPreview(frontMd: string, type: string): string {
  const text = type === 'cloze' ? clozeFront(frontMd, 0) : frontMd;
  return text
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PREVIEW_LEN);
}

// Variantes de revisão do conteúdo. Cloze: c1..cN (c0 não é uma variante válida).
function variantsFor(type: string, frontMd: string): string[] {
  if (type === 'basic') return ['fwd'];
  if (type === 'reversible') return ['fwd', 'rev'];
  return clozeNumbers(frontMd)
    .filter((n) => n >= 1)
    .map((n) => `c${n}`);
}

function assertContent(type: string, frontMd: string, backMd: string): string[] {
  const variants = variantsFor(type, frontMd);
  if (type === 'cloze') {
    if (variants.length === 0) throw new AppError(400, 'cloze_without_deletions');
    return variants;
  }
  if (frontMd.trim() === '') throw new AppError(400, 'empty_side');
  if (type === 'reversible' && backMd.trim() === '') throw new AppError(400, 'empty_side');
  return variants;
}

const variantOrder = (v: string): number => (v === 'fwd' ? 0 : v === 'rev' ? 1 : 1 + Number(v.slice(1)));

const toSummary = (c: SummaryRow): CardSummary => ({
  id: c.id,
  type: c.type as CardType,
  preview: c.preview,
  noteId: c.noteId,
  topicId: c.topicId,
  tags: c.tags.map((t) => t.tag.name).sort(),
  createdAt: c.createdAt.toISOString(),
  items: c.items
    .map((i) => ({
      id: i.id,
      variant: i.variant,
      state: i.state as CardSummary['items'][number]['state'],
      nextReview: i.nextReview.toISOString(),
    }))
    .sort((a, b) => variantOrder(a.variant) - variantOrder(b.variant)),
});

const toDetail = (c: DetailRow): CardDetail => ({
  ...toSummary(c),
  frontMd: c.frontMd,
  backMd: c.backMd,
  updatedAt: c.updatedAt.toISOString(),
});

export function createCardsService(prisma: PrismaClient) {
  const repo = createCardsRepository(prisma);

  async function getCard(id: string): Promise<CardDetail> {
    const c = await repo.findById(id);
    if (!c) throw notFound();
    return toDetail(c);
  }

  async function assertLinks(noteId?: string | null, topicId?: string | null): Promise<void> {
    if (noteId && !(await repo.noteExists(noteId))) throw new AppError(400, 'invalid_note');
    if (topicId && !(await repo.topicExists(topicId))) throw new AppError(400, 'invalid_topic');
  }

  return {
    async list(q: CardsQuery): Promise<CardsPage> {
      const { items, total } = await repo.list(
        {
          noteId: q.noteId,
          topicIdSets: await resolveTopicIdSets(prisma, q),
          tag: q.tag ? normalizeTagName(q.tag) : undefined,
          type: q.type,
          state: q.state,
        },
        (q.page - 1) * q.pageSize,
        q.pageSize,
      );
      return { items: items.map(toSummary), page: q.page, pageSize: q.pageSize, total };
    },

    get: getCard,

    async create(input: CreateCard): Promise<CardDetail> {
      const backMd = input.backMd ?? '';
      const variants = assertContent(input.type, input.frontMd, backMd);
      await assertLinks(input.noteId, input.topicId);
      const id = await repo.create(
        {
          type: input.type,
          frontMd: input.frontMd,
          backMd,
          preview: buildPreview(input.frontMd, input.type),
          noteId: input.noteId,
          topicId: input.topicId,
        },
        input.tags ?? [],
        variants,
      );
      return getCard(id);
    },

    async update(id: string, input: UpdateCard): Promise<CardDetail> {
      const card = await repo.findById(id);
      if (!card) throw notFound();
      if (input.type !== undefined && input.type !== card.type) {
        throw new AppError(400, 'type_immutable');
      }
      const frontMd = input.frontMd ?? card.frontMd;
      const backMd = input.backMd ?? card.backMd;
      const variants = assertContent(card.type, frontMd, backMd);
      await assertLinks(input.noteId, input.topicId);

      // Se todos os itens ativos estão suspensos/arquivados, variantes novas ou reativadas herdam o estado.
      const states = new Set(await repo.activeItemStates(id));
      const only = states.size === 1 ? [...states][0]! : null;
      const lockedState = only === 'suspended' || only === 'archived' ? only : null;

      await repo.update(
        id,
        {
          frontMd,
          backMd,
          preview: buildPreview(frontMd, card.type),
          noteId: input.noteId,
          topicId: input.topicId,
        },
        input.tags,
        variants.map((variant) => ({ variant, lockedState })),
      );
      return getCard(id);
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.softDelete(id))) throw notFound();
    },

    async act(id: string, action: CardAction): Promise<CardDetail> {
      if (!(await repo.applyAction(id, action))) throw notFound();
      return getCard(id);
    },

    async reviews(id: string, page: number, pageSize: number): Promise<CardReviewsPage> {
      if (!(await repo.findById(id))) throw notFound();
      const { items, total } = await repo.reviews(id, (page - 1) * pageSize, pageSize);
      return {
        items: items.map((r) => ({
          reviewedAt: r.reviewedAt.toISOString(),
          variant: r.reviewItem.variant,
          rating: r.rating,
          responseMs: r.responseMs,
          intervalBefore: r.intervalBefore,
          intervalAfter: r.intervalAfter,
        })),
        page,
        pageSize,
        total,
      };
    },
  };
}
