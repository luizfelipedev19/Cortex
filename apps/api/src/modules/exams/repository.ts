import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';

export type Db = PrismaClient | Prisma.TransactionClient;

const SQL_DEADLOCK = 1205;

// Código nativo do SQL Server quando o erro vem do driver direto ou embrulhado pelo adapter do Prisma.
function nativeCode(e: unknown): number | undefined {
  const err = e as {
    number?: number;
    originalError?: { number?: number };
    meta?: { driverAdapterError?: { cause?: { originalCode?: number | string; number?: number } } };
  };
  const cause = err.meta?.driverAdapterError?.cause;
  const raw = err.number ?? err.originalError?.number ?? cause?.number ?? cause?.originalCode;
  return raw === undefined ? undefined : Number(raw);
}

// Deadlock/serialização (P2034 ou 1205) → 409 exam_busy; pool esgotado (P2028) → 503 server_busy.
export function dbErrorToHttp(e: unknown): never {
  if (e instanceof AppError) throw e;
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2028') {
    throw new AppError(503, 'server_busy');
  }
  if (
    (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') ||
    nativeCode(e) === SQL_DEADLOCK
  ) {
    throw new AppError(409, 'exam_busy');
  }
  throw e;
}

// elapsed_ms é INT: um exame sem limite esquecido por mais de ~24,8 dias estouraria a coluna.
export const MAX_ELAPSED_MS = 2_147_483_647;
export const clampElapsedMs = (ms: number): number => Math.min(Math.max(0, ms), MAX_ELAPSED_MS);

export const BATCH = 100;
export const chunk = <T>(arr: readonly T[], size = BATCH): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

export const ACTIVE_STATUSES = ['in_progress', 'paused'];

// Sem corrigir: nunca traz correct_option_ids nem is_correct. Usado nas respostas de exame em andamento.
const itemMetaSelect = {
  id: true,
  position: true,
  questionId: true,
  questionVersion: true,
  selectedOptionIds: true,
  answeredAt: true,
  flagged: true,
  question: { select: { version: true, deletedAt: true } },
} satisfies Prisma.ExamQuestionSelect;


export interface PoolRow {
  id: string;
  type: string;
  weight: number;
  version: number;
  topicId: string;
  attempts: number;
  wrong: number;
}

export interface NewExamQuestion {
  id: string;
  examId: string;
  position: number;
  questionId: string;
  questionVersion: number;
  weight: number;
  optionIds: string;
  correctOptionIds: string;
  domainId: string | null;
  domainName: string | null;
}

export interface PoolFilters {
  trackId: string;
  difficulties?: string[];
  topicScope?: string[];
}

export function createExamsRepository(prisma: PrismaClient) {
  return {
    transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
      prisma.$transaction(fn, { timeout: 30_000 }),

    lockExam: (tx: Prisma.TransactionClient, id: string) =>
      tx.$queryRaw`SELECT id FROM exams WITH (UPDLOCK, ROWLOCK) WHERE id = ${id}`,

    // HOLDLOCK: segura o lock até o fim da tx, serializando criações concorrentes na mesma trilha.
    async lockTrack(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM tracks WITH (UPDLOCK, HOLDLOCK) WHERE id = ${id}`;
      return rows.length > 0;
    },

    findExam: (db: Db, id: string) => db.exam.findUnique({ where: { id } }),
    findExamsByIds: (db: Db, ids: string[]) => db.exam.findMany({ where: { id: { in: ids } } }),
    activeInTrack: (db: Db, trackId: string) =>
      db.exam.findMany({ where: { trackId, status: { in: ACTIVE_STATUSES } }, select: { id: true } }),
    // Toda escrita de elapsed_ms passa pelo clamp aqui.
    updateExam: (db: Db, id: string, data: Prisma.ExamUncheckedUpdateInput) =>
      db.exam.update({
        where: { id },
        data: typeof data.elapsedMs === 'number' ? { ...data, elapsedMs: clampElapsedMs(data.elapsedMs) } : data,
      }),

    async list(where: Prisma.ExamWhereInput, skip: number, take: number) {
      const [items, total] = await Promise.all([
        prisma.exam.findMany({ where, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], skip, take }),
        prisma.exam.count({ where }),
      ]);
      return { items, total };
    },

    async answeredCounts(db: Db, examIds: string[]): Promise<Map<string, number>> {
      if (examIds.length === 0) return new Map();
      const rows = await db.examQuestion.groupBy({
        by: ['examId'],
        where: { examId: { in: examIds }, answeredAt: { not: null } },
        _count: { _all: true },
      });
      return new Map(rows.map((r) => [r.examId, r._count._all]));
    },

    itemsMeta: (db: Db, examId: string) =>
      db.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' }, select: itemMetaSelect }),
    itemMeta: (db: Db, examId: string, position: number) =>
      db.examQuestion.findUnique({
        where: { examId_position: { examId, position } },
        select: { ...itemMetaSelect, optionIds: true, correctOptionIds: true, isCorrect: true },
      }),
    // Itens completos (com gabarito): só para a finalização, sob o lock do exame.
    itemsFull: (db: Db, examId: string) =>
      db.examQuestion.findMany({ where: { examId }, orderBy: { position: 'asc' } }),
    itemsForResult: (db: Db, examId: string) =>
      db.examQuestion.findMany({
        where: { examId },
        orderBy: { position: 'asc' },
        select: {
          position: true,
          questionId: true,
          weight: true,
          domainId: true,
          domainName: true,
          answeredAt: true,
          flagged: true,
          isCorrect: true,
          cardId: true,
          question: { select: { type: true, preview: true } },
        },
      }),
    saveAnswer: (
      db: Db,
      examId: string,
      position: number,
      data: { selectedOptionIds: string | null; flagged: boolean; answeredAt: Date | null },
    ) => db.examQuestion.update({ where: { examId_position: { examId, position } }, data }),

    setCorrectness: async (db: Db, ids: string[], isCorrect: boolean) => {
      for (const part of chunk(ids)) {
        await db.examQuestion.updateMany({ where: { id: { in: part } }, data: { isCorrect } });
      }
    },
    insertAttempts: async (db: Db, rows: Prisma.QuestionAttemptCreateManyInput[]) => {
      for (const part of chunk(rows)) await db.questionAttempt.createMany({ data: part });
    },

    findTrack: (db: Db, id: string) =>
      db.track.findUnique({
        where: { id },
        include: { domains: { orderBy: [{ position: 'asc' }, { name: 'asc' }] } },
      }),
    topicsOfTrack: (db: Db, trackId: string) =>
      db.topic.findMany({ where: { trackId }, select: { id: true, parentId: true, domainId: true } }),

    // Pool por JOIN com a trilha (nunca IN de ids de questão: limite de 2.100 parâmetros).
    // O escopo de temas vai como um único JSON (OPENJSON) pelo mesmo motivo.
    async pool(db: Db, f: PoolFilters): Promise<PoolRow[]> {
      const difficulty = f.difficulties?.length
        ? Prisma.sql`AND q.difficulty IN (${Prisma.join(f.difficulties)})`
        : Prisma.empty;
      const scope = f.topicScope
        ? Prisma.sql`AND t.id IN (SELECT CONVERT(uniqueidentifier, [value]) FROM OPENJSON(${JSON.stringify(f.topicScope)}))`
        : Prisma.empty;
      const rows = await db.$queryRaw<
        { id: string; type: string; weight: number; version: number; topicId: string; attempts: number; wrong: number }[]
      >(Prisma.sql`
        SELECT q.id, q.type, q.weight, q.version, q.topic_id AS topicId,
               ISNULL(a.attempts, 0) AS attempts, ISNULL(a.wrong, 0) AS wrong
        FROM questions q
        JOIN topics t ON t.id = q.topic_id
        LEFT JOIN (
          SELECT qa.question_id, COUNT(*) AS attempts, SUM(CASE WHEN qa.is_correct = 0 THEN 1 ELSE 0 END) AS wrong
          FROM question_attempts qa
          JOIN questions q2 ON q2.id = qa.question_id
          JOIN topics t2 ON t2.id = q2.topic_id
          WHERE t2.track_id = ${f.trackId}
          GROUP BY qa.question_id
        ) a ON a.question_id = q.id
        WHERE t.track_id = ${f.trackId}
          AND q.deleted_at IS NULL
          AND q.type <> 'essay'
          ${difficulty}
          ${scope}`);
      return rows.map((r) => ({
        ...r,
        id: r.id.toLowerCase(),
        topicId: r.topicId.toLowerCase(),
        attempts: Number(r.attempts),
        wrong: Number(r.wrong),
      }));
    },

    activeOptionsOf: async (db: Db, questionIds: string[]) => {
      const out: { id: string; questionId: string; isCorrect: boolean }[] = [];
      for (const part of chunk(questionIds)) {
        out.push(
          ...(await db.questionOption.findMany({
            where: { questionId: { in: part }, deletedAt: null },
            orderBy: { position: 'asc' },
            select: { id: true, questionId: true, isCorrect: true },
          })),
        );
      }
      return out;
    },

    insertExam: (db: Db, data: Prisma.ExamUncheckedCreateInput) => db.exam.create({ data }),
    insertItems: async (db: Db, rows: NewExamQuestion[]) => {
      for (const part of chunk(rows)) await db.examQuestion.createMany({ data: part });
    },

    // Texto ao vivo: inclui opções soft-deleted presentes no snapshot.
    liveQuestion: (db: Db, id: string) =>
      db.question.findUnique({
        where: { id },
        select: { type: true, statementMd: true, explanationMd: true, topicId: true },
      }),
    // updateMany: um UPDATE só (update() adiciona SELECT antes e depois).
    setCardId: (db: Db, id: string, cardId: string) =>
      db.examQuestion.updateMany({ where: { id }, data: { cardId } }),
    liveOptions: (db: Db, ids: string[]) =>
      db.questionOption.findMany({ where: { id: { in: ids } }, select: { id: true, textMd: true } }),

    // Em lote (≤ BATCH ids por consulta) para a geração de flashcards.
    liveQuestions: async (db: Db, ids: string[]) => {
      const out = [];
      for (const part of chunk(ids)) {
        out.push(
          ...(await db.question.findMany({
            where: { id: { in: part } },
            select: { id: true, statementMd: true, explanationMd: true, topicId: true },
          })),
        );
      }
      return out;
    },
    liveOptionsBatch: async (db: Db, ids: string[]) => {
      const out: { id: string; textMd: string }[] = [];
      for (const part of chunk(ids)) {
        out.push(...(await db.questionOption.findMany({ where: { id: { in: part } }, select: { id: true, textMd: true } })));
      }
      return out;
    },
  };
}

export type ExamsRepo = ReturnType<typeof createExamsRepository>;
