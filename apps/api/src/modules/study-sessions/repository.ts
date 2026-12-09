import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

const select = {
  id: true,
  trackId: true,
  topicId: true,
  startedAt: true,
  durationS: true,
  studyDay: true,
  note: true,
  createdAt: true,
} as const;

export function createStudySessionsRepository(prisma: PrismaClient) {
  return {
    trackExists: async (id: string) => (await prisma.track.count({ where: { id } })) > 0,
    topicTrack: (id: string) => prisma.topic.findUnique({ where: { id }, select: { trackId: true } }),
    find: (id: string) => prisma.studySession.findUnique({ where: { id }, select }),
    create: (data: Omit<Prisma.StudySessionUncheckedCreateInput, 'userId'>) =>
      prisma.studySession.create({ data: { ...data, userId: currentUserId() }, select }),
    async list(where: Prisma.StudySessionWhereInput, skip: number, take: number) {
      const [items, total] = await Promise.all([
        prisma.studySession.findMany({
          where,
          select,
          orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.studySession.count({ where }),
      ]);
      return { items, total };
    },
    remove: (id: string) => prisma.studySession.deleteMany({ where: { id } }),
  };
}
