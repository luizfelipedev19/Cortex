import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

const withDomains = {
  domains: { orderBy: [{ position: 'asc' }, { name: 'asc' }] },
} satisfies Prisma.TrackInclude;

export function createTracksRepository(prisma: PrismaClient) {
  return {
    list: () =>
      prisma.track.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: withDomains }),
    findById: (id: string) => prisma.track.findUnique({ where: { id }, include: withDomains }),
    create: (data: { name: string; description?: string | null }) =>
      prisma.track.create({ data, include: withDomains }),
    async update(id: string, data: Prisma.TrackUncheckedUpdateInput) {
      return prisma.track.update({ where: { id }, data, include: withDomains });
    },
    // Sessões e topics antes da trilha (FK NoAction); parent_id é anulado antes porque auto-relação também é NoAction.
    // exams/exam_questions caem em cascata.
    remove: (id: string) =>
      prisma.$transaction(async (tx) => {
        await tx.studySession.deleteMany({ where: { trackId: id } });
        await tx.topic.updateMany({ where: { trackId: id }, data: { parentId: null } });
        await tx.topic.deleteMany({ where: { trackId: id } });
        await tx.track.delete({ where: { id } });
      }, { timeout: 30_000 }),

    countDomains: (trackId: string) => prisma.domain.count({ where: { trackId } }),
    findDomain: (id: string) => prisma.domain.findUnique({ where: { id } }),
    createDomain: (data: { trackId: string; name: string; weightPercent: number; position: number }) =>
      prisma.domain.create({ data }),
    updateDomain: (id: string, data: { name?: string; weightPercent?: number }) =>
      prisma.domain.update({ where: { id }, data }),
    deleteDomain: (id: string) => prisma.domain.delete({ where: { id } }),
  };
}
