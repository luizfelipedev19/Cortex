import { computeStreak, localDayRangeUtc, type DashboardToday } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { reviewRepository } from '../review/repository.js';
import { loadDayState, studyDayDate } from '../review/service.js';
import { dashboardRepository as repo } from './repository.js';

export function createDashboardService(prisma: PrismaClient) {
  return {
    async today(): Promise<DashboardToday> {
      const s = await loadDayState(prisma);
      const studyDay = studyDayDate(s.day);
      const { start, end } = localDayRangeUtc(s.day, s.settings.timezone);
      const [streakDays, practice, exams, sessions] = await Promise.all([
        reviewRepository.streakDays(prisma),
        repo.practiceMs(prisma, studyDay),
        repo.examMs(prisma, start, end),
        repo.sessionMs(prisma, studyDay),
      ]);
      const days = streakDays.map((d) => d.toISOString().slice(0, 10));
      return {
        day: s.day,
        pending: { review: s.due, new: s.new, total: s.due + s.new },
        studiedMs: s.studiedMs,
        reviewsToday: s.doneReview + s.doneNew,
        streak: computeStreak(days, s.day),
        // Cards + prática + simulados finalizados hoje + sessões: fontes disjuntas (sem contagem dupla).
        studyGoal: {
          targetMin: s.settings.dailyStudyGoalMin,
          doneMs: s.studiedMs + practice + exams + sessions,
        },
      };
    },
  };
}
