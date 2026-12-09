import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { upsertTagIds } from '../tags/repository.js';
import { currentUserId } from '../../lib/tenant.js';

const itemSelect = { id: true, variant: true, state: true, nextReview: true } as const;

// Listagens nunca trazem front_md/back_md.
const summarySelect = {
  id: true,
  type: true,
  preview: true,
  noteId: true,
  topicId: true,
  createdAt: true,
  tags: { select: { tag: { select: { name: true } } } },
  items: { where: { deletedAt: null }, select: itemSelect },
} satisfies Prisma.CardSelect;

export interface CardFilters {
  noteId?: string;
  topicIdSets: string[][];
  tag?: string;
  type?: string;
  state?: string;
}

export interface CardData {
  type: string;
  frontMd: string;
  backMd: string;
  preview: string;
  noteId?: string | null;
  topicId?: string | null;
}

export type CardAction = 'suspend' | 'unsuspend' | 'archive' | 'unarchive' | 'reset';

export function createCardsRepository(prisma: PrismaClient) {
  return {
    async list(filters: CardFilters, skip: number, take: number) {
      const where: Prisma.CardWhereInput = {
        deletedAt: null,
        noteId: filters.noteId,
        type: filters.type,
        AND: [
          ...filters.topicIdSets.map((ids) => ({ topicId: { in: ids } })),
          ...(filters.tag ? [{ tags: { some: { tag: { name: filters.tag } } } }] : []),
          ...(filters.state
            ? [{ items: { some: { state: filters.state, deletedAt: null } } }]
            : []),
        ],
      };
      const [items, total] = await Promise.all([
        prisma.card.findMany({
          where,
          select: summarySelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.card.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string) =>
      prisma.card.findFirst({
        where: { id, deletedAt: null },
        select: { ...summarySelect, frontMd: true, backMd: true, updatedAt: true },
      }),

    noteExists: async (id: string) =>
      (await prisma.note.count({ where: { id, deletedAt: null } })) > 0,
    topicExists: async (id: string) => (await prisma.topic.count({ where: { id } })) > 0,

    create: (data: CardData, tags: string[], variants: string[]) =>
      prisma.$transaction((tx) => insertCardTx(tx, { ...data, tags, variants })),

    // Retorna false se o card sumiu (DELETE concorrente). Estado e itens são lidos dentro da tx.
    update: (
      id: string,
      data: Partial<Omit<CardData, 'type'>>,
      tags: string[] | undefined,
      variants: string[],
    ) =>
      prisma.$transaction(async (tx) => {
        const now = new Date();
        const { count } = await tx.card.updateMany({
          where: { id, deletedAt: null },
          data: { ...data, updatedAt: now },
        });
        if (count === 0) return false;
        if (tags) await replaceTags(tx, id, tags);

        const existing = await tx.reviewItem.findMany({
          where: { cardId: id },
          select: { id: true, variant: true, deletedAt: true, lastReviewedAt: true, state: true },
        });
        // Se todos os itens ativos estão suspensos/arquivados, variantes novas ou reativadas herdam o estado.
        const states = new Set(existing.filter((i) => i.deletedAt === null).map((i) => i.state));
        const only = states.size === 1 ? [...states][0]! : null;
        const lockedState = only === 'suspended' || only === 'archived' ? only : null;

        const byVariant = new Map(existing.map((i) => [i.variant, i]));
        const wanted = new Set(variants);

        const removed = existing.filter((i) => !wanted.has(i.variant) && i.deletedAt === null);
        if (removed.length) {
          await tx.reviewItem.updateMany({
            where: { id: { in: removed.map((i) => i.id) } },
            data: { deletedAt: now },
          });
        }
        const created: string[] = [];
        for (const variant of variants) {
          const cur = byVariant.get(variant);
          if (!cur) {
            created.push(variant);
          } else if (cur.deletedAt !== null) {
            await tx.reviewItem.update({
              where: { id: cur.id },
              data: {
                deletedAt: null,
                state: lockedState ?? (cur.lastReviewedAt ? 'review' : 'new'),
              },
            });
          }
        }
        if (created.length) {
          await tx.reviewItem.createMany({
            data: created.map((variant) => ({
              userId: currentUserId(),
              cardId: id,
              variant,
              state: lockedState ?? 'new',
              nextReview: now,
            })),
          });
        }
        return true;
      }),

    applyAction: (id: string, action: CardAction) =>
      prisma.$transaction(async (tx) => {
        const card = await tx.card.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
        if (!card) return false;
        const base = { cardId: id, deletedAt: null };
        const now = new Date();
        if (action === 'suspend') {
          await tx.reviewItem.updateMany({ where: base, data: { state: 'suspended' } });
        } else if (action === 'archive') {
          await tx.reviewItem.updateMany({ where: base, data: { state: 'archived' } });
        } else if (action === 'reset') {
          await tx.reviewItem.updateMany({
            where: base,
            data: {
              ease: 2.5,
              intervalDays: 0,
              repetitions: 0,
              state: 'new',
              nextReview: now,
              lastReviewedAt: null,
            },
          });
        } else {
          // Reativar: sem revisão anterior volta a new; senão, review.
          const from = action === 'unsuspend' ? 'suspended' : 'archived';
          await tx.reviewItem.updateMany({
            where: { ...base, state: from, lastReviewedAt: null },
            data: { state: 'new' },
          });
          await tx.reviewItem.updateMany({
            where: { ...base, state: from, lastReviewedAt: { not: null } },
            data: { state: 'review' },
          });
        }
        await tx.card.update({ where: { id }, data: { updatedAt: now } });
        return true;
      }),

    softDelete: (id: string) =>
      prisma.$transaction(async (tx) => {
        const now = new Date();
        const { count } = await tx.card.updateMany({
          where: { id, deletedAt: null },
          data: { deletedAt: now },
        });
        if (count === 0) return false;
        await tx.reviewItem.updateMany({
          where: { cardId: id, deletedAt: null },
          data: { deletedAt: now },
        });
        return true;
      }),

    async reviews(cardId: string, skip: number, take: number) {
      const where = { cardId };
      const [items, total] = await Promise.all([
        prisma.cardReview.findMany({
          where,
          select: {
            reviewedAt: true,
            rating: true,
            responseMs: true,
            intervalBefore: true,
            intervalAfter: true,
            reviewItem: { select: { variant: true } },
          },
          orderBy: [{ reviewedAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.cardReview.count({ where }),
      ]);
      return { items, total };
    },
  };
}

// Insere card + tags + itens de revisão numa transação já aberta (usada também pelo simulado).
export async function insertCardTx(
  tx: Prisma.TransactionClient,
  data: CardData & { tags?: string[]; tagIds?: string[]; variants: string[]; sourceQuestionId?: string | null },
): Promise<string> {
  const card = await tx.card.create({
    data: {
      userId: currentUserId(),
      type: data.type,
      frontMd: data.frontMd,
      backMd: data.backMd,
      preview: data.preview,
      noteId: data.noteId ?? null,
      topicId: data.topicId ?? null,
      sourceQuestionId: data.sourceQuestionId ?? null,
    },
  });
  // Card novo: não há tags a apagar. `tagIds` (já resolvidos) evita o upsert por card em chamadas em lote.
  const tagIds = data.tagIds ?? (await upsertTagIds(tx, data.tags ?? []));
  if (tagIds.length) {
    await tx.cardTag.createMany({
      data: tagIds.map((tagId) => ({ userId: currentUserId(), cardId: card.id, tagId })),
    });
  }
  const now = new Date();
  await tx.reviewItem.createMany({
    data: data.variants.map((variant) => ({
      userId: currentUserId(),
      cardId: card.id,
      variant,
      state: 'new',
      nextReview: now,
    })),
  });
  return card.id;
}

async function replaceTags(tx: Prisma.TransactionClient, cardId: string, tags: string[]) {
  await tx.cardTag.deleteMany({ where: { cardId } });
  const tagIds = await upsertTagIds(tx, tags);
  if (tagIds.length) {
    await tx.cardTag.createMany({ data: tagIds.map((tagId) => ({ userId: currentUserId(), cardId, tagId })) });
  }
}
