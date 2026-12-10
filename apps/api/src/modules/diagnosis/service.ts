import { diagnose, localDayKey, type Diagnosis, type TopicWindow } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';
import { createEngagementService } from '../engagement/service.js';
import { createPlanService } from '../plan/service.js';
import { studyDayDate } from '../review/service.js';
import { getSettings } from '../settings/service.js';

const DAY_MS = 86_400_000;
const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const MAX_TOPICS = 80;

export function createDiagnosisService(prisma: PrismaClient) {
  const engagement = createEngagementService(prisma);
  const plan = createPlanService(prisma);

  /** Respostas por tema nas duas últimas semanas (7 + 7 dias), via questão → tema; `user_id` em todas as tabelas. */
  async function topicWindows(now: Date, prevFrom: Date, prevTo: Date, nowFrom: Date): Promise<TopicWindow[]> {
    const uid = currentUserId();
    const rows = await prisma.$queryRaw<{ id: string; name: string; an: number; cn: number; ap: number; cp: number }[]>`
      SELECT TOP (${MAX_TOPICS}) t.id AS id, t.name AS name,
        SUM(CASE WHEN a.study_day >= ${nowFrom} THEN 1 ELSE 0 END) AS an,
        SUM(CASE WHEN a.study_day >= ${nowFrom} AND a.is_correct = 1 THEN 1 ELSE 0 END) AS cn,
        SUM(CASE WHEN a.study_day <= ${prevTo} THEN 1 ELSE 0 END) AS ap,
        SUM(CASE WHEN a.study_day <= ${prevTo} AND a.is_correct = 1 THEN 1 ELSE 0 END) AS cp
      FROM question_attempts a
      JOIN questions q ON q.id = a.question_id AND q.user_id = ${uid}
      JOIN topics t ON t.id = q.topic_id AND t.user_id = ${uid}
      WHERE a.user_id = ${uid} AND a.study_day >= ${prevFrom} AND a.study_day <= ${now}
      GROUP BY t.id, t.name
      ORDER BY COUNT(*) DESC`;
    return rows.map((r) => ({ topicId: r.id, name: r.name, attemptsNow: Number(r.an), correctNow: Number(r.cn), attemptsPrev: Number(r.ap), correctPrev: Number(r.cp) }));
  }

  return {
    async get(): Promise<Diagnosis> {
      const { timezone } = await getSettings(prisma);
      const to = localDayKey(new Date(), timezone);
      const from = addDays(to, -6);
      const prevTo = addDays(from, -1);
      const prevFrom = addDays(prevTo, -6);
      const [topics, week, overdue] = await Promise.all([
        topicWindows(studyDayDate(to), studyDayDate(prevFrom), studyDayDate(prevTo), studyDayDate(from)),
        engagement.weekly(),
        plan.overdue(),
      ]);
      return { from, to, actions: diagnose({ topics, activeDays: week.current.activeDays, overdueTasks: overdue.count }) };
    },
  };
}
