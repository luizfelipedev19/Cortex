import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { upsertTagIds } from '../tags/repository.js';

const relations = {
  topics: { select: { topicId: true } },
  tags: { select: { tag: { select: { name: true } } } },
} as const;

// Listagens nunca trazem body_md.
const summarySelect = { id: true, title: true, updatedAt: true, ...relations } as const;

export function createNotesRepository(prisma: PrismaClient) {
  return {
    async list(filters: { topicIdSets: string[][]; tag?: string }, skip: number, take: number) {
      const where: Prisma.NoteWhereInput = {
        deletedAt: null,
        AND: [
          ...filters.topicIdSets.map((ids) => ({ topics: { some: { topicId: { in: ids } } } })),
          ...(filters.tag ? [{ tags: { some: { tag: { name: filters.tag } } } }] : []),
        ],
      };
      const [items, total] = await Promise.all([
        prisma.note.findMany({
          where,
          select: summarySelect,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.note.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string) =>
      prisma.note.findFirst({
        where: { id, deletedAt: null },
        select: { ...summarySelect, bodyMd: true, createdAt: true },
      }),
    cardCount: (noteId: string) => prisma.card.count({ where: { noteId, deletedAt: null } }),
    existingTopicCount: (ids: string[]) => prisma.topic.count({ where: { id: { in: ids } } }),

    // Base para resolver os temas de uma trilha e a subárvore de um tema.
    topicTrackId: async (id: string) =>
      (await prisma.topic.findUnique({ where: { id }, select: { trackId: true } }))?.trackId ?? null,
    trackEdges: (trackId: string) =>
      prisma.topic.findMany({ where: { trackId }, select: { id: true, parentId: true } }),
    trackTopicIds: async (trackId: string) =>
      (await prisma.topic.findMany({ where: { trackId }, select: { id: true } })).map((t) => t.id),

    create: (data: { title: string; bodyMd: string; topicIds: string[]; tags: string[] }) =>
      prisma.$transaction(async (tx) => {
        const note = await tx.note.create({ data: { title: data.title, bodyMd: data.bodyMd } });
        await replaceRelations(tx, note.id, data.topicIds, data.tags);
        return note.id;
      }),

    update: (
      id: string,
      data: { title?: string; bodyMd?: string; topicIds?: string[]; tags?: string[] },
    ) =>
      prisma.$transaction(async (tx) => {
        // updatedAt explícito: mudar só tags/temas também conta como edição da nota.
        await tx.note.update({
          where: { id },
          data: { title: data.title, bodyMd: data.bodyMd, updatedAt: new Date() },
        });
        await replaceRelations(tx, id, data.topicIds, data.tags);
      }),

    async softDelete(id: string): Promise<boolean> {
      const { count } = await prisma.note.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      return count > 0;
    },
  };
}

async function replaceRelations(
  tx: Prisma.TransactionClient,
  noteId: string,
  topicIds?: string[],
  tags?: string[],
): Promise<void> {
  if (topicIds) {
    await tx.noteTopic.deleteMany({ where: { noteId } });
    const unique = [...new Set(topicIds)];
    if (unique.length) {
      await tx.noteTopic.createMany({ data: unique.map((topicId) => ({ noteId, topicId })) });
    }
  }
  if (tags) {
    await tx.noteTag.deleteMany({ where: { noteId } });
    const tagIds = await upsertTagIds(tx, tags);
    if (tagIds.length) {
      await tx.noteTag.createMany({ data: tagIds.map((tagId) => ({ noteId, tagId })) });
    }
  }
}
