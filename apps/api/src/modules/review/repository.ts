import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

const dueWhere = (state: 'review' | 'new', dayEnd: Date): Prisma.ReviewItemWhereInput => ({
  state,
  deletedAt: null,
  nextReview: { lt: dayEnd },
});

export const reviewRepository = {
  // Feitos no dia, por was_new (COUNT sobre o índice de study_day).
  async doneToday(db: Db, studyDay: Date) {
    const rows = await db.cardReview.groupBy({
      by: ['wasNew'],
      where: { studyDay },
      _count: { _all: true },
      _sum: { responseMs: true },
    });
    let doneReview = 0;
    let doneNew = 0;
    let studiedMs = 0;
    for (const r of rows) {
      if (r.wasNew) doneNew += r._count._all;
      else doneReview += r._count._all;
      studiedMs += r._sum.responseMs ?? 0;
    }
    return { doneReview, doneNew, studiedMs };
  },

  countDue: (db: Db, state: 'review' | 'new', dayEnd: Date) =>
    db.reviewItem.count({ where: dueWhere(state, dayEnd) }),

  // Select mínimo: nada de conteúdo.
  dueItems: (db: Db, state: 'review' | 'new', dayEnd: Date, take: number) =>
    take <= 0
      ? Promise.resolve([])
      : db.reviewItem.findMany({
          where: dueWhere(state, dayEnd),
          select: { id: true, cardId: true, variant: true, state: true },
          orderBy: { nextReview: 'asc' },
          take,
        }),

  // Conteúdo só do lote, por PK.
  cardsByIds: (db: Db, ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([])
      : db.card.findMany({
          where: { id: { in: ids }, deletedAt: null },
          select: { id: true, type: true, frontMd: true, backMd: true },
        }),

  async streakDays(db: Db): Promise<Date[]> {
    const rows = await db.$queryRaw<{ study_day: Date }[]>`
      SELECT DISTINCT TOP 1000 study_day FROM card_reviews ORDER BY study_day DESC`;
    return rows.map((r) => r.study_day);
  },

  findItem: (tx: Db, id: string) => tx.reviewItem.findUnique({ where: { id } }),
};
