import type { BulkQuestions, QuestionCollection, QuestionCollectionsResponse } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { currentUserId } from '../../lib/tenant.js';

const MAX_COLLECTIONS = 200;

interface StatRow {
  collection_id: string | null;
  total: number;
  unanswered: number;
  attempts: number;
  correct: number;
}

/** `prisma` é o cliente com escopo do usuário; o SQL manual filtra por `user_id` à mão. */
export function createQuestionCollectionsService(prisma: PrismaClient) {
  return {
    async list(): Promise<QuestionCollectionsResponse> {
      const userId = currentUserId();
      const [cols, rows] = await Promise.all([
        prisma.questionCollection.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.$queryRaw<StatRow[]>`
          SELECT q.collection_id,
                 COUNT(*) AS total,
                 SUM(CASE WHEN a.n IS NULL THEN 1 ELSE 0 END) AS unanswered,
                 SUM(ISNULL(a.n, 0)) AS attempts,
                 SUM(ISNULL(a.c, 0)) AS correct
          FROM questions q
          LEFT JOIN (
            SELECT question_id, COUNT(*) AS n, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS c
            FROM question_attempts WHERE user_id = ${userId} GROUP BY question_id
          ) a ON a.question_id = q.id
          WHERE q.user_id = ${userId} AND q.deleted_at IS NULL
          GROUP BY q.collection_id`,
      ]);
      const byId = new Map(rows.filter((r) => r.collection_id).map((r) => [r.collection_id!.toLowerCase(), r]));
      const items: QuestionCollection[] = cols.map((c) => {
        const r = byId.get(c.id.toLowerCase());
        return { id: c.id, name: c.name, total: Number(r?.total ?? 0), unanswered: Number(r?.unanswered ?? 0), attempts: Number(r?.attempts ?? 0), correct: Number(r?.correct ?? 0) };
      });
      const uncollected = Number(rows.find((r) => r.collection_id === null)?.total ?? 0);
      return { items, uncollected, total: items.reduce((n, c) => n + c.total, uncollected) };
    },

    async create(name: string): Promise<QuestionCollection> {
      if ((await prisma.questionCollection.count()) >= MAX_COLLECTIONS) throw new AppError(409, 'collection_limit');
      const c = await prisma.questionCollection.create({ data: { name, userId: currentUserId() } });
      return { id: c.id, name: c.name, total: 0, unanswered: 0, attempts: 0, correct: 0 };
    },

    async rename(id: string, name: string): Promise<void> {
      const { count } = await prisma.questionCollection.updateMany({ where: { id }, data: { name } });
      if (count === 0) throw notFound();
    },

    /** Apaga a coleção; as questões ficam, sem coleção (o banco faz SET NULL). */
    async remove(id: string): Promise<void> {
      const { count } = await prisma.questionCollection.deleteMany({ where: { id } });
      if (count === 0) throw notFound();
    },

    /** Mover ou excluir várias questões de uma vez. Ids de outra conta simplesmente não contam. */
    async bulk(input: BulkQuestions): Promise<{ affected: number }> {
      const ids = [...new Set(input.ids)];
      if (input.action === 'delete') {
        const { count } = await prisma.question.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: { deletedAt: new Date() } });
        return { affected: count };
      }
      if (input.collectionId && (await prisma.questionCollection.count({ where: { id: input.collectionId } })) === 0) {
        throw new AppError(400, 'invalid_collection');
      }
      const { count } = await prisma.question.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: { collectionId: input.collectionId } });
      return { affected: count };
    },
  };
}
