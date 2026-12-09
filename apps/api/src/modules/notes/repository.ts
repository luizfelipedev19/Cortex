import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { upsertTagIds } from '../tags/repository.js';
import { currentUserId } from '../../lib/tenant.js';

const relations = {
  topics: { select: { topicId: true } },
  tags: { select: { tag: { select: { name: true } } } },
} as const;

// Listagens nunca trazem body_md.
const summarySelect = {
  id: true,
  title: true,
  updatedAt: true,
  folderId: true,
  position: true,
  pinnedAt: true,
  ...relations,
} as const;

export function createNotesRepository(prisma: PrismaClient) {
  return {
    async list(filters: { topicIdSets: string[][]; tag?: string; folderId?: string; pinned?: boolean }, skip: number, take: number) {
      const where: Prisma.NoteWhereInput = {
        deletedAt: null,
        ...(filters.folderId ? { folderId: filters.folderId } : {}),
        ...(filters.pinned ? { pinnedAt: { not: null } } : {}),
        AND: [
          ...filters.topicIdSets.map((ids) => ({ topics: { some: { topicId: { in: ids } } } })),
          ...(filters.tag ? [{ tags: { some: { tag: { name: filters.tag } } } }] : []),
        ],
      };
      const [items, total] = await Promise.all([
        prisma.note.findMany({
          where,
          select: summarySelect,
          orderBy: filters.pinned
            ? [{ pinnedAt: 'desc' }, { id: 'asc' }]
            : [{ updatedAt: 'desc' }, { id: 'asc' }],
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
    folderExists: async (id: string) => (await prisma.folder.count({ where: { id } })) > 0,
    existingTopicCount: (ids: string[]) => prisma.topic.count({ where: { id: { in: ids } } }),

    create: (data: {
      title: string;
      bodyMd: string;
      topicIds: string[];
      tags: string[];
      folderId?: string | null;
      position?: number;
    }) =>
      prisma.$transaction(async (tx) => {
        const note = await tx.note.create({
          data: {
            userId: currentUserId(),
            title: data.title,
            bodyMd: data.bodyMd,
            folderId: data.folderId ?? null,
            position: data.position ?? 0,
          },
        });
        await replaceRelations(tx, note.id, data.topicIds, data.tags);
        return note.id;
      }),

    update: (
      id: string,
      data: {
        title?: string;
        bodyMd?: string;
        topicIds?: string[];
        tags?: string[];
        folderId?: string | null;
        position?: number;
        pinned?: boolean;
      },
    ) =>
      prisma.$transaction(async (tx) => {
        const { pinned, ...content } = data;
        // updatedAt explícito: mudar só tags/temas também conta como edição da nota.
        const edited = Object.values(content).some((v) => v !== undefined);
        if (edited) {
          await tx.note.update({
            where: { id },
            data: {
              title: data.title,
              bodyMd: data.bodyMd,
              folderId: data.folderId,
              position: data.position,
              updatedAt: new Date(),
            },
          });
        }
        // Fixar ou desafixar não é edição: em SQL direto, porque o @updatedAt do Prisma datar a nota de novo
        // a faria subir em "recentes". O filtro por user_id mantém o isolamento entre contas.
        if (pinned !== undefined) {
          await tx.$executeRaw`UPDATE notes SET pinned_at = ${pinned ? new Date() : null} WHERE id = ${id} AND user_id = ${currentUserId()}`;
        }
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
      await tx.noteTopic.createMany({
        data: unique.map((topicId) => ({ userId: currentUserId(), noteId, topicId })),
      });
    }
  }
  if (tags) {
    await tx.noteTag.deleteMany({ where: { noteId } });
    const tagIds = await upsertTagIds(tx, tags);
    if (tagIds.length) {
      await tx.noteTag.createMany({ data: tagIds.map((tagId) => ({ userId: currentUserId(), noteId, tagId })) });
    }
  }
}
