import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

const topicSelect = {
  id: true,
  parentId: true,
  domainId: true,
  name: true,
  position: true,
  statusOverride: true,
} as const;

export function createTopicsRepository(prisma: PrismaClient | Prisma.TransactionClient) {
  return {
    trackExists: async (id: string) => (await prisma.track.count({ where: { id } })) > 0,
    listByTrack: (trackId: string) =>
      prisma.topic.findMany({
        where: { trackId },
        select: topicSelect,
        orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      }),
    // Só id/parentId: base para checar ciclos e resolver subárvores.
    edges: (trackId: string) =>
      prisma.topic.findMany({ where: { trackId }, select: { id: true, parentId: true } }),
    findById: (id: string) =>
      prisma.topic.findUnique({ where: { id }, select: { ...topicSelect, trackId: true } }),
    findDomain: (id: string) => prisma.domain.findUnique({ where: { id }, select: { trackId: true } }),
    create: (data: {
      trackId: string;
      domainId: string | null;
      parentId: string | null;
      name: string;
      position: number;
    }) => prisma.topic.create({ data: { ...data, userId: currentUserId() }, select: topicSelect }),
    update: (
      id: string,
      data: {
        domainId?: string | null;
        parentId?: string | null;
        name?: string;
        position?: number;
        statusOverride?: string | null;
      },
    ) => prisma.topic.update({ where: { id }, data, select: topicSelect }),
    countChildren: (parentId: string) => prisma.topic.count({ where: { parentId } }),
    countSiblings: (trackId: string, parentId: string | null) =>
      prisma.topic.count({ where: { trackId, parentId } }),
    remove: (id: string) => prisma.topic.delete({ where: { id } }),
  };
}
