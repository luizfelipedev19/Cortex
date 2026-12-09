import {
  localDayKey,
  type CreateStudySession,
  type StudySession,
  type StudySessionsPage,
  type StudySessionsQuery,
} from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { studyDayDate } from '../review/service.js';
import { getSettings } from '../settings/service.js';
import { createStudySessionsRepository } from './repository.js';

// Tolerância de relógio entre cliente e servidor para "sessão terminando agora".
const CLOCK_SKEW_MS = 60_000;

type Row = NonNullable<Awaited<ReturnType<ReturnType<typeof createStudySessionsRepository>['find']>>>;

const toDto = (r: Row): StudySession => ({
  id: r.id,
  trackId: r.trackId,
  topicId: r.topicId,
  startedAt: r.startedAt.toISOString(),
  durationS: r.durationS,
  studyDay: r.studyDay.toISOString().slice(0, 10),
  note: r.note,
  createdAt: r.createdAt.toISOString(),
});

export function createStudySessionsService(prisma: PrismaClient) {
  const repo = createStudySessionsRepository(prisma);

  return {
    async create(input: CreateStudySession): Promise<{ session: StudySession; created: boolean }> {
      const existing = await repo.find(input.id);
      if (existing) return { session: toDto(existing), created: false };

      if (!(await repo.trackExists(input.trackId))) throw notFound();
      if (input.topicId) {
        const topic = await repo.topicTrack(input.topicId);
        if (!topic || topic.trackId !== input.trackId) throw new AppError(400, 'invalid_topic');
      }
      const startedAt = new Date(input.startedAt);
      if (startedAt.getTime() + input.durationS * 1000 > Date.now() + CLOCK_SKEW_MS) {
        throw new AppError(400, 'invalid_time');
      }
      const { timezone } = await getSettings(prisma);
      try {
        const row = await repo.create({
          id: input.id,
          trackId: input.trackId,
          topicId: input.topicId ?? null,
          startedAt,
          durationS: input.durationS,
          studyDay: studyDayDate(localDayKey(startedAt, timezone)),
          note: input.note || null,
        });
        return { session: toDto(row), created: true };
      } catch (e) {
        // Mesmo id em duas requisições simultâneas: a perdedora devolve o registro da vencedora.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          const row = await repo.find(input.id);
          if (row) return { session: toDto(row), created: false };
          // O id existe, mas é de outra conta (o cliente com escopo não a enxerga): conflito, sem expor nada.
          throw new AppError(409, 'id_conflict');
        }
        throw e;
      }
    },

    async list(q: StudySessionsQuery): Promise<StudySessionsPage> {
      const where: Prisma.StudySessionWhereInput = {
        ...(q.trackId ? { trackId: q.trackId } : {}),
        ...(q.topicId ? { topicId: q.topicId } : {}),
        ...(q.from || q.to
          ? {
              studyDay: {
                ...(q.from ? { gte: studyDayDate(q.from) } : {}),
                ...(q.to ? { lte: studyDayDate(q.to) } : {}),
              },
            }
          : {}),
      };
      const { items, total } = await repo.list(where, (q.page - 1) * q.pageSize, q.pageSize);
      return { items: items.map(toDto), page: q.page, pageSize: q.pageSize, total };
    },

    async remove(id: string): Promise<void> {
      if ((await repo.remove(id)).count === 0) throw notFound();
    },
  };
}
