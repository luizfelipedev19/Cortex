import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

const num = (v: unknown): number => Number(v ?? 0);

export interface WindowStats {
  studyMs: number;
  reviews: number;
  attempts: number;
  correct: number;
  exams: number;
  planDone: number;
}

/** SQL manual: toda subconsulta filtra por `user_id` (o escopo automático do Prisma não cobre raw). */
export function createEngagementRepository(prisma: PrismaClient) {
  return {
    /** Dias de estudo com revisão de card, questão respondida ou sessão registrada (mais recentes primeiro). */
    async studyDays(): Promise<Date[]> {
      const uid = currentUserId();
      const rows = await prisma.$queryRaw<{ d: Date }[]>`
        SELECT TOP 1000 d FROM (
          SELECT study_day AS d FROM card_reviews WHERE user_id = ${uid}
          UNION SELECT study_day FROM question_attempts WHERE user_id = ${uid}
          UNION SELECT study_day FROM study_sessions WHERE user_id = ${uid}
        ) x ORDER BY d DESC`;
      return rows.map((r) => r.d);
    },

    async examFinishTimes(): Promise<Date[]> {
      const rows = await prisma.$queryRaw<{ t: Date }[]>`
        SELECT TOP 1000 finished_at AS t FROM exams
        WHERE user_id = ${currentUserId()} AND status = 'finished' AND finished_at IS NOT NULL
        ORDER BY finished_at DESC`;
      return rows.map((r) => r.t);
    },

    async planDoneTimes(): Promise<Date[]> {
      const rows = await prisma.$queryRaw<{ t: Date }[]>`
        SELECT TOP 1000 done_at AS t FROM plan_items
        WHERE user_id = ${currentUserId()} AND done_at IS NOT NULL ORDER BY done_at DESC`;
      return rows.map((r) => r.t);
    },

    /** Totais de sempre (cards, questões, simulados, notas, plano e tempo de estudo). */
    async totals() {
      const uid = currentUserId();
      // Uma passada por tabela (antes eram 11 subconsultas, com cards/questões/simulados lidos várias vezes).
      const [r] = await prisma.$queryRaw<Record<string, unknown>[]>`
        SELECT cr.n AS reviews, cr.ms AS ms_cards,
               qa.n AS attempts, qa.ok AS correct, qa.ms AS ms_practice,
               ex.n AS exams, ex.passed AS passed, ex.ms AS ms_exams,
               nt.n AS notes, pl.n AS plan_done, ss.s AS s_sessions
        FROM (SELECT COUNT(*) AS n, ISNULL(SUM(CAST(response_ms AS bigint)), 0) AS ms FROM card_reviews WHERE user_id = ${uid}) cr,
             (SELECT COUNT(*) AS n,
                     ISNULL(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) AS ok,
                     ISNULL(SUM(CASE WHEN source = 'practice' THEN CAST(response_ms AS bigint) ELSE 0 END), 0) AS ms
                FROM question_attempts WHERE user_id = ${uid}) qa,
             (SELECT COUNT(*) AS n,
                     ISNULL(SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END), 0) AS passed,
                     ISNULL(SUM(CAST(elapsed_ms AS bigint)), 0) AS ms
                FROM exams WHERE user_id = ${uid} AND status = 'finished') ex,
             (SELECT COUNT(*) AS n FROM notes WHERE user_id = ${uid} AND deleted_at IS NULL) nt,
             (SELECT COUNT(*) AS n FROM plan_items WHERE user_id = ${uid} AND done_at IS NOT NULL) pl,
             (SELECT ISNULL(SUM(CAST(duration_s AS bigint)), 0) AS s FROM study_sessions WHERE user_id = ${uid}) ss`;
      return {
        reviews: num(r?.reviews),
        attempts: num(r?.attempts),
        correct: num(r?.correct),
        exams: num(r?.exams),
        passed: num(r?.passed),
        notes: num(r?.notes),
        planDone: num(r?.plan_done),
        studyMs: num(r?.ms_cards) + num(r?.ms_practice) + num(r?.ms_exams) + num(r?.s_sessions) * 1000,
      };
    },

    /** Estatísticas de uma janela de dias: [fromDay, toDay] em study_day e [start, end) em UTC. */
    async window(fromDay: Date, toDay: Date, start: Date, end: Date): Promise<WindowStats> {
      const uid = currentUserId();
      const [r] = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT
          (SELECT COUNT(*) FROM card_reviews WHERE user_id = ${uid} AND study_day BETWEEN ${fromDay} AND ${toDay}) AS reviews,
          (SELECT COUNT(*) FROM question_attempts WHERE user_id = ${uid} AND study_day BETWEEN ${fromDay} AND ${toDay}) AS attempts,
          (SELECT COUNT(*) FROM question_attempts WHERE user_id = ${uid} AND is_correct = 1 AND study_day BETWEEN ${fromDay} AND ${toDay}) AS correct,
          (SELECT COUNT(*) FROM exams WHERE user_id = ${uid} AND status = 'finished' AND finished_at >= ${start} AND finished_at < ${end}) AS exams,
          (SELECT COUNT(*) FROM plan_items WHERE user_id = ${uid} AND done_at >= ${start} AND done_at < ${end}) AS plan_done,
          (SELECT ISNULL(SUM(CAST(response_ms AS bigint)), 0) FROM card_reviews WHERE user_id = ${uid} AND study_day BETWEEN ${fromDay} AND ${toDay}) AS ms_cards,
          (SELECT ISNULL(SUM(CAST(response_ms AS bigint)), 0) FROM question_attempts WHERE user_id = ${uid} AND source = 'practice' AND study_day BETWEEN ${fromDay} AND ${toDay}) AS ms_practice,
          (SELECT ISNULL(SUM(CAST(elapsed_ms AS bigint)), 0) FROM exams WHERE user_id = ${uid} AND status = 'finished' AND finished_at >= ${start} AND finished_at < ${end}) AS ms_exams,
          (SELECT ISNULL(SUM(CAST(duration_s AS bigint)), 0) FROM study_sessions WHERE user_id = ${uid} AND study_day BETWEEN ${fromDay} AND ${toDay}) AS s_sessions`);
      return {
        reviews: num(r?.reviews),
        attempts: num(r?.attempts),
        correct: num(r?.correct),
        exams: num(r?.exams),
        planDone: num(r?.plan_done),
        studyMs: num(r?.ms_cards) + num(r?.ms_practice) + num(r?.ms_exams) + num(r?.s_sessions) * 1000,
      };
    },

    /** Tempo de estudo por dia (cards, prática e sessões) desde `fromDay`; simulados vêm de `examDurations`. */
    async dailyMs(fromDay: Date): Promise<{ d: Date; ms: number }[]> {
      const uid = currentUserId();
      const rows = await prisma.$queryRaw<{ d: Date; ms: unknown }[]>(Prisma.sql`
        SELECT d, SUM(ms) AS ms FROM (
          SELECT study_day AS d, SUM(CAST(response_ms AS bigint)) AS ms FROM card_reviews
            WHERE user_id = ${uid} AND study_day >= ${fromDay} GROUP BY study_day
          UNION ALL SELECT study_day, SUM(CAST(response_ms AS bigint)) FROM question_attempts
            WHERE user_id = ${uid} AND source = 'practice' AND study_day >= ${fromDay} GROUP BY study_day
          UNION ALL SELECT study_day, SUM(CAST(duration_s AS bigint)) * 1000 FROM study_sessions
            WHERE user_id = ${uid} AND study_day >= ${fromDay} GROUP BY study_day
        ) x GROUP BY d`);
      return rows.map((r) => ({ d: r.d, ms: num(r.ms) }));
    },

    async examDurations(since: Date): Promise<{ t: Date; ms: number }[]> {
      const rows = await prisma.$queryRaw<{ t: Date; ms: unknown }[]>(Prisma.sql`
        SELECT finished_at AS t, elapsed_ms AS ms FROM exams
        WHERE user_id = ${currentUserId()} AND status = 'finished' AND finished_at >= ${since}`);
      return rows.map((r) => ({ t: r.t, ms: num(r.ms) }));
    },

    storedAchievements: () => prisma.achievement.findMany({ select: { code: true, unlockedAt: true } }),
    unlock: (code: string) => prisma.achievement.create({ data: { code, userId: currentUserId() } }),
  };
}
