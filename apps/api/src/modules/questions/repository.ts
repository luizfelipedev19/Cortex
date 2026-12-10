import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { isDeadlockOrSerialization } from '../../lib/db-errors.js';
import { AppError } from '../../lib/errors.js';
import { upsertTagIds } from '../tags/repository.js';
import { currentUserId } from '../../lib/tenant.js';

type Db = PrismaClient | Prisma.TransactionClient;

// Deadlock/falha de serialização do SQL Server (1205) vira 409, não 500.
function conflictTo409(e: unknown): never {
  throw isDeadlockOrSerialization(e) ? new AppError(409, 'question_conflict') : e;
}

// Listagens nunca trazem *_md nem search_text.
const summarySelect = {
  id: true,
  type: true,
  preview: true,
  difficulty: true,
  weight: true,
  topicId: true,
  noteId: true,
  collectionId: true,
  source: true,
  year: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { name: true } } } },
} satisfies Prisma.QuestionSelect;

const detailSelect = {
  ...summarySelect,
  statementMd: true,
  explanationMd: true,
  answerMd: true,
  version: true,
  options: {
    where: { deletedAt: null },
    orderBy: { position: 'asc' },
    select: { id: true, position: true, textMd: true, isCorrect: true },
  },
} satisfies Prisma.QuestionSelect;

export interface QuestionFilters {
  noteId?: string;
  topicIdSets: string[][];
  tag?: string;
  type?: string;
  difficulty?: string;
  /** Id da coleção ou "none" (sem coleção). */
  collectionId?: string;
  /** Texto já normalizado (ver normalizeSearch). */
  search?: string;
  status?: 'unanswered' | 'missed';
}

const exportSelect = {
  id: true,
  createdAt: true,
  type: true,
  statementMd: true,
  explanationMd: true,
  answerMd: true,
  difficulty: true,
  weight: true,
  topicId: true,
  source: true,
  year: true,
  tags: { select: { tag: { select: { name: true } } } },
  options: {
    where: { deletedAt: null },
    orderBy: { position: 'asc' },
    select: { textMd: true, isCorrect: true },
  },
} satisfies Prisma.QuestionSelect;

export type ExportRow = Prisma.QuestionGetPayload<{ select: typeof exportSelect }>;

export interface QuestionData {
  statementMd: string;
  explanationMd: string;
  answerMd: string | null;
  preview: string;
  searchText: string;
  statementHash: string;
  difficulty: string;
  weight: number;
  source: string | null;
  year: number | null;
  topicId: string | null;
  noteId: string | null;
}

export interface OptionRow {
  id: string;
  position: number;
  textMd: string;
  isCorrect: boolean;
}

export interface AttemptData {
  id: string;
  questionId: string;
  questionVersion: number;
  selectedOptionIds: string | null;
  textAnswer: string | null;
  isCorrect: boolean;
  responseMs: number;
  answeredAt: Date;
  studyDay: Date;
}

export type DetailRow = NonNullable<Awaited<ReturnType<typeof findDetail>>>;
export type SummaryRow = Awaited<ReturnType<ReturnType<typeof createQuestionsRepository>['list']>>['items'][number];

const filtersWhere = (filters: QuestionFilters): Prisma.QuestionWhereInput => ({
  deletedAt: null,
  noteId: filters.noteId,
  type: filters.type,
  difficulty: filters.difficulty,
  collectionId: filters.collectionId === 'none' ? null : filters.collectionId,
  ...(filters.search ? { searchText: { contains: filters.search } } : {}),
  ...(filters.status === 'unanswered' ? { attempts: { none: {} } } : {}),
  ...(filters.status === 'missed' ? { attempts: { some: { isCorrect: false } } } : {}),
  AND: [
    ...filters.topicIdSets.map((ids) => ({ topicId: { in: ids } })),
    ...(filters.tag ? [{ tags: { some: { tag: { name: filters.tag } } } }] : []),
  ],
});

const findDetail = (db: Db, id: string) =>
  db.question.findFirst({ where: { id, deletedAt: null }, select: detailSelect });

async function replaceTags(tx: Prisma.TransactionClient, questionId: string, tags: string[]) {
  await tx.questionTag.deleteMany({ where: { questionId } });
  const tagIds = await upsertTagIds(tx, tags);
  if (tagIds.length) {
    await tx.questionTag.createMany({
      data: tagIds.map((tagId) => ({ userId: currentUserId(), questionId, tagId })),
    });
  }
}

export function createQuestionsRepository(prisma: PrismaClient) {
  return {
    async list(filters: QuestionFilters, skip: number, take: number) {
      const where = filtersWhere(filters);
      const [items, total] = await Promise.all([
        prisma.question.findMany({
          where,
          select: summarySelect,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.question.count({ where }),
      ]);
      return { items, total };
    },

    // Estatística calculada na consulta, só para os ids da página.
    async stats(ids: string[]) {
      const rows = ids.length
        ? await prisma.questionAttempt.groupBy({
            by: ['questionId', 'isCorrect'],
            where: { questionId: { in: ids } },
            _count: { _all: true },
            _max: { answeredAt: true },
          })
        : [];
      const out = new Map<string, { attempts: number; correct: number; lastAttemptAt: Date | null }>();
      for (const r of rows) {
        const cur = out.get(r.questionId) ?? { attempts: 0, correct: 0, lastAttemptAt: null };
        cur.attempts += r._count._all;
        if (r.isCorrect) cur.correct += r._count._all;
        const last = r._max.answeredAt;
        if (last && (!cur.lastAttemptAt || last > cur.lastAttemptAt)) cur.lastAttemptAt = last;
        out.set(r.questionId, cur);
      }
      return out;
    },

    // Keyset por (created_at, id) crescente: custo constante por página, sem OFFSET.
    exportPage: (filters: QuestionFilters, after: { createdAt: Date; id: string } | null, take: number) =>
      prisma.question.findMany({
        where: {
          ...filtersWhere(filters),
          ...(after
            ? {
                OR: [
                  { createdAt: { gt: after.createdAt } },
                  { createdAt: after.createdAt, id: { gt: after.id } },
                ],
              }
            : {}),
        },
        select: exportSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take,
      }),

    findById: (id: string) => findDetail(prisma, id),

    noteExists: async (db: Db, id: string) =>
      (await db.note.count({ where: { id, deletedAt: null } })) > 0,
    topicExists: async (db: Db, id: string) => (await db.topic.count({ where: { id } })) > 0,

    create: (
      data: QuestionData & { type: string },
      options: { textMd: string; isCorrect: boolean }[],
      tags: string[],
      checkLinks: (tx: Prisma.TransactionClient) => Promise<void>,
    ) =>
      prisma.$transaction(async (tx) => {
        await checkLinks(tx);
        const q = await tx.question.create({ data: { ...data, userId: currentUserId() } });
        if (options.length) {
          await tx.questionOption.createMany({
            data: options.map((o, position) => ({ userId: currentUserId(), questionId: q.id, position, ...o })),
          });
        }
        await replaceTags(tx, q.id, tags);
        return q.id;
      }),

    // O estado é lido dentro da tx; `build` decide o que gravar (ou lança AppError). Retorna o detalhe pós-update, ou null/false se a questão sumiu.
    update: (
      id: string,
      build: (current: DetailRow, tx: Prisma.TransactionClient) => Promise<UpdatePlan>,
    ) =>
      prisma.$transaction(async (tx) => {
        // Serializa PATCHes da mesma questão: sem o lock, dois partem do mesmo estado de opções e o resultado mistura os dois.
        await tx.$queryRaw`SELECT id FROM questions WITH (UPDLOCK, ROWLOCK) WHERE id = ${id} AND user_id = ${currentUserId()}`;
        const current = await findDetail(tx, id);
        if (!current) return false;
        const plan = await build(current, tx);
        const now = new Date();
        const { count } = await tx.question.updateMany({
          where: { id, deletedAt: null },
          data: {
            ...plan.data,
            version: plan.bumpVersion ? { increment: 1 } : undefined,
            updatedAt: now,
          },
        });
        if (count === 0) return false;

        const opts = plan.options;
        if (opts) {
          if (opts.removeIds.length) {
            await tx.questionOption.updateMany({
              where: { id: { in: opts.removeIds } },
              data: { deletedAt: now },
            });
          }
          for (const o of opts.update) {
            await tx.questionOption.update({
              where: { id: o.id },
              data: { position: o.position, textMd: o.textMd, isCorrect: o.isCorrect },
            });
          }
          if (opts.create.length) {
            await tx.questionOption.createMany({
              data: opts.create.map((o) => ({ userId: currentUserId(), questionId: id, ...o })),
            });
          }
        }
        if (plan.tags) await replaceTags(tx, id, plan.tags);
        // Relido sob o lock: a resposta é exatamente o estado que este PATCH gravou.
        return findDetail(tx, id);
      }).catch(conflictTo409),

    softDelete: async (id: string) => {
      const { count } = await prisma.question.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      return count > 0;
    },

    findForPractice: (id: string) =>
      prisma.question.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true,
          type: true,
          version: true,
          statementMd: true,
          topicId: true,
          tags: { select: { tag: { select: { name: true } } } },
          options: {
            where: { deletedAt: null },
            orderBy: { position: 'asc' },
            select: { id: true, position: true, textMd: true, isCorrect: true },
          },
        },
      }),

    findVersion: (id: string) =>
      prisma.question.findFirst({ where: { id, deletedAt: null }, select: { version: true } }),

    async attempts(questionId: string, skip: number, take: number) {
      const where = { questionId };
      const [items, total] = await Promise.all([
        prisma.questionAttempt.findMany({
          where,
          orderBy: [{ answeredAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
        }),
        prisma.questionAttempt.count({ where }),
      ]);
      return { items, total };
    },

    findQuestionForAttempt: (db: Db, id: string) =>
      db.question.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true,
          type: true,
          version: true,
          explanationMd: true,
          answerMd: true,
          statementMd: true,
          topicId: true,
          noteId: true,
          options: {
            where: { deletedAt: null },
            orderBy: { position: 'asc' },
            select: { id: true, isCorrect: true, textMd: true },
          },
        },
      }),

    hasErrorCard: async (db: Db, questionId: string) =>
      (await db.card.count({ where: { sourceQuestionId: questionId, deletedAt: null } })) > 0,

    findAttempt: (db: Db, id: string) => db.questionAttempt.findUnique({ where: { id } }),

    insertAttempt: (db: Db, data: AttemptData) =>
      db.questionAttempt.create({ data: { ...data, userId: currentUserId() } }),
  };
}

export interface UpdatePlan {
  data: Partial<QuestionData>;
  bumpVersion: boolean;
  tags?: string[];
  options?: {
    removeIds: string[];
    update: OptionRow[];
    create: { position: number; textMd: string; isCorrect: boolean }[];
  };
}
