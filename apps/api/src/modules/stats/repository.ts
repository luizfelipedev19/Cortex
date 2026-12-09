import { MATURE_INTERVAL_DAYS } from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

export interface QuestionAgg {
  topicId: string;
  total: number;
  attempted: number;
  attempts: number;
  correct: number;
  lastCorrect: number;
}
export interface CardAgg {
  topicId: string;
  total: number;
  reviewed: number;
  mature: number;
  inReview: number;
}
export interface StudyAgg {
  topicId: string;
  studyMs: number;
}

export function createStatsRepository(prisma: PrismaClient) {
  return {
    findTrack: (id: string) =>
      prisma.track.findUnique({
        where: { id },
        select: { id: true, examDate: true, targetScore: true, passScore: true },
      }),
    countTopics: (trackId: string) => prisma.topic.count({ where: { trackId } }),
    topics: (trackId: string) =>
      prisma.topic.findMany({
        where: { trackId },
        select: { id: true, parentId: true, domainId: true, name: true, statusOverride: true },
        orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      }),
    domains: (trackId: string) =>
      prisma.domain.findMany({
        where: { trackId },
        select: { id: true, name: true, weightPercent: true },
        orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      }),

    // Questões e tentativas por tema. A última tentativa de cada questão vem de ROW_NUMBER,
    // sempre pelo JOIN com a trilha (nunca IN de ids de questão: limite de 2.100 parâmetros).
    async questionAgg(trackId: string): Promise<QuestionAgg[]> {
      const rows = await prisma.$queryRaw<
        {
          topicId: string;
          total: number;
          attempted: number;
          attempts: number;
          correct: number;
          lastCorrect: number;
        }[]
      >(Prisma.sql`
        SELECT t.id AS topicId,
               COUNT(q.id) AS total,
               SUM(CASE WHEN x.attempts > 0 THEN 1 ELSE 0 END) AS attempted,
               ISNULL(SUM(x.attempts), 0) AS attempts,
               ISNULL(SUM(x.correct), 0) AS correct,
               SUM(CASE WHEN x.last_correct = 1 THEN 1 ELSE 0 END) AS lastCorrect
        FROM topics t
        JOIN questions q ON q.topic_id = t.id AND q.deleted_at IS NULL AND q.user_id = ${currentUserId()}
        LEFT JOIN (
          SELECT r.question_id,
                 COUNT(*) AS attempts,
                 SUM(CASE WHEN r.is_correct = 1 THEN 1 ELSE 0 END) AS correct,
                 MAX(CASE WHEN r.rn = 1 AND r.is_correct = 1 THEN 1 ELSE 0 END) AS last_correct
          FROM (
            SELECT qa.question_id, qa.is_correct,
                   ROW_NUMBER() OVER (PARTITION BY qa.question_id ORDER BY qa.answered_at DESC, qa.id DESC) AS rn
            FROM question_attempts qa
            JOIN questions q2 ON q2.id = qa.question_id
            JOIN topics t2 ON t2.id = q2.topic_id
            WHERE t2.track_id = ${trackId} AND qa.user_id = ${currentUserId()}
          ) r
          GROUP BY r.question_id
        ) x ON x.question_id = q.id
        WHERE t.track_id = ${trackId} AND t.user_id = ${currentUserId()}
        GROUP BY t.id`);
      return rows.map((r) => ({
        topicId: r.topicId.toLowerCase(),
        total: Number(r.total),
        attempted: Number(r.attempted),
        attempts: Number(r.attempts),
        correct: Number(r.correct),
        lastCorrect: Number(r.lastCorrect),
      }));
    },

    // Itens de revisão (variantes) dos cards do tema: "reviewed" = com ao menos 1 revisão.
    async cardAgg(trackId: string): Promise<CardAgg[]> {
      const rows = await prisma.$queryRaw<
        { topicId: string; total: number; reviewed: number; mature: number; inReview: number }[]
      >(Prisma.sql`
        SELECT t.id AS topicId,
               COUNT(ri.id) AS total,
               SUM(CASE WHEN ri.last_reviewed_at IS NOT NULL THEN 1 ELSE 0 END) AS reviewed,
               SUM(CASE WHEN ri.interval_days >= ${MATURE_INTERVAL_DAYS} THEN 1 ELSE 0 END) AS mature,
               SUM(CASE WHEN ri.state = 'review' THEN 1 ELSE 0 END) AS inReview
        FROM topics t
        JOIN cards c ON c.topic_id = t.id AND c.deleted_at IS NULL AND c.user_id = ${currentUserId()}
        JOIN review_items ri ON ri.card_id = c.id AND ri.deleted_at IS NULL AND ri.user_id = ${currentUserId()}
        WHERE t.track_id = ${trackId} AND t.user_id = ${currentUserId()}
        GROUP BY t.id`);
      return rows.map((r) => ({
        topicId: r.topicId.toLowerCase(),
        total: Number(r.total),
        reviewed: Number(r.reviewed),
        mature: Number(r.mature),
        inReview: Number(r.inReview),
      }));
    },

    async studyAgg(trackId: string): Promise<StudyAgg[]> {
      const rows = await prisma.$queryRaw<{ topicId: string; seconds: number }[]>(Prisma.sql`
        SELECT t.id AS topicId, SUM(CAST(s.duration_s AS bigint)) AS seconds
        FROM topics t
        JOIN study_sessions s ON s.topic_id = t.id AND s.user_id = ${currentUserId()}
        WHERE t.track_id = ${trackId} AND t.user_id = ${currentUserId()}
        GROUP BY t.id`);
      return rows.map((r) => ({ topicId: r.topicId.toLowerCase(), studyMs: Number(r.seconds) * 1000 }));
    },

    finishedExams: (trackId: string, take: number) =>
      prisma.exam.findMany({
        where: { trackId, status: 'finished', finishedAt: { not: null } },
        orderBy: [{ finishedAt: 'desc' }, { id: 'asc' }],
        take,
        select: {
          id: true,
          mode: true,
          finishedAt: true,
          questionCount: true,
          scoreScaled: true,
          scorePct: true,
          scaleMin: true,
          scaleMax: true,
          passScore: true,
          passed: true,
        },
      }),
  };
}
