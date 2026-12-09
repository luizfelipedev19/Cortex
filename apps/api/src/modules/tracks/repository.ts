import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

const withDomains = {
  domains: { orderBy: [{ position: 'asc' }, { name: 'asc' }] },
} satisfies Prisma.TrackInclude;

type Tx = Prisma.TransactionClient;

const lockTrack = (tx: Tx, id: string) =>
  tx.$queryRaw<{ id: string }[]>`SELECT id FROM tracks WITH (UPDLOCK, HOLDLOCK) WHERE id = ${id} AND user_id = ${currentUserId()}`;

async function lockAndFind(tx: Tx, id: string) {
  if ((await lockTrack(tx, id)).length === 0) return null;
  return tx.track.findUnique({ where: { id }, include: withDomains });
}

export function createTracksRepository(prisma: PrismaClient) {
  return {
    list: () =>
      prisma.track.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: withDomains }),
    findById: (id: string) => prisma.track.findUnique({ where: { id }, include: withDomains }),
    create: (data: { name: string; description?: string | null }) =>
      prisma.track.create({ data: { ...data, userId: currentUserId() }, include: withDomains }),
    // Lê, valida e grava na MESMA tx com a linha travada: PATCHes concorrentes não validam sobre valores velhos.
    // `build` recebe a trilha atual e devolve os dados (ou lança). null = trilha não existe.
    update: (
      id: string,
      build: (cur: NonNullable<Awaited<ReturnType<typeof lockAndFind>>>) => Prisma.TrackUncheckedUpdateInput,
    ) =>
      prisma.$transaction(
        async (tx) => {
          const cur = await lockAndFind(tx, id);
          if (!cur) return null;
          return tx.track.update({ where: { id }, data: build(cur), include: withDomains });
        },
        { timeout: 30_000 },
      ),
    // Sessões, itens do cronograma e topics antes da trilha (FK NoAction); parent_id é anulado antes porque auto-relação também é NoAction.
    // exams/exam_questions caem em cascata.
    remove: (id: string) =>
      prisma.$transaction(async (tx) => {
        // Mesmo lock da criação de simulado (que trava a trilha e depois lê topics): ordem única, sem ciclo de espera.
        await lockTrack(tx, id);
        await tx.studySession.deleteMany({ where: { trackId: id } });
        await tx.planItem.deleteMany({ where: { trackId: id } });
        await tx.topic.updateMany({ where: { trackId: id }, data: { parentId: null } });
        await tx.topic.deleteMany({ where: { trackId: id } });
        await tx.track.delete({ where: { id } });
      }, { timeout: 30_000 }),

    countDomains: (trackId: string) => prisma.domain.count({ where: { trackId } }),
    findDomain: (id: string) => prisma.domain.findUnique({ where: { id } }),
    createDomain: (data: { trackId: string; name: string; weightPercent: number; position: number }) =>
      prisma.domain.create({ data: { ...data, userId: currentUserId() } }),
    updateDomain: (id: string, data: { name?: string; weightPercent?: number }) =>
      prisma.domain.update({ where: { id }, data }),
    deleteDomain: (id: string) => prisma.domain.delete({ where: { id } }),
  };
}
