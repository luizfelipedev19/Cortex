import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

const num = (v: unknown): number => Number(v ?? 0);

export const dashboardRepository = {
  // SUM em bigint: elapsed_ms é INT e dois simulados sem limite estourariam a soma em INT.
  async practiceMs(db: PrismaClient, studyDay: Date): Promise<number> {
    const [r] = await db.$queryRaw<{ ms: unknown }[]>(Prisma.sql`
      SELECT ISNULL(SUM(CAST(response_ms AS bigint)), 0) AS ms
      FROM question_attempts WHERE user_id = ${currentUserId()} AND source = 'practice' AND study_day = ${studyDay}`);
    return num(r?.ms);
  },
  async examMs(db: PrismaClient, start: Date, end: Date): Promise<number> {
    const [r] = await db.$queryRaw<{ ms: unknown }[]>(Prisma.sql`
      SELECT ISNULL(SUM(CAST(elapsed_ms AS bigint)), 0) AS ms
      FROM exams WHERE user_id = ${currentUserId()} AND status = 'finished' AND finished_at >= ${start} AND finished_at < ${end}`);
    return num(r?.ms);
  },
  async attemptsOn(db: PrismaClient, studyDay: Date): Promise<number> {
    const [r] = await db.$queryRaw<{ n: unknown }[]>(Prisma.sql`
      SELECT COUNT(*) AS n FROM question_attempts WHERE user_id = ${currentUserId()} AND study_day = ${studyDay}`);
    return num(r?.n);
  },
  async planDoneBetween(db: PrismaClient, start: Date, end: Date): Promise<number> {
    const [r] = await db.$queryRaw<{ n: unknown }[]>(Prisma.sql`
      SELECT COUNT(*) AS n FROM plan_items WHERE user_id = ${currentUserId()} AND done_at >= ${start} AND done_at < ${end}`);
    return num(r?.n);
  },
  async sessionMs(db: PrismaClient, studyDay: Date): Promise<number> {
    const [r] = await db.$queryRaw<{ s: unknown }[]>(Prisma.sql`
      SELECT ISNULL(SUM(CAST(duration_s AS bigint)), 0) AS s
      FROM study_sessions WHERE user_id = ${currentUserId()} AND study_day = ${studyDay}`);
    return num(r?.s) * 1000;
  },
};
