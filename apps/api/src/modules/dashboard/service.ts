import { localDayRangeUtc, type DashboardToday } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createEngagementService } from '../engagement/service.js';
import { loadDayState, studyDayDate } from '../review/service.js';
import { dashboardRepository as repo } from './repository.js';

export function createDashboardService(prisma: PrismaClient) {
  const engagement = createEngagementService(prisma);
  return {
    async today(): Promise<DashboardToday> {
      const s = await loadDayState(prisma);
      const studyDay = studyDayDate(s.day);
      const { start, end } = localDayRangeUtc(s.day, s.settings.timezone);
      const [streak, practice, exams, sessions, attemptsToday, planDoneToday, xp] = await Promise.all([
        // Sequência unificada: cards, questões, sessões, simulados e tarefas do cronograma contam juntos.
        engagement.streak(s.day, s.settings.timezone),
        repo.practiceMs(prisma, studyDay),
        repo.examMs(prisma, start, end),
        repo.sessionMs(prisma, studyDay),
        repo.attemptsOn(prisma, studyDay),
        repo.planDoneBetween(prisma, start, end),
        engagement.xp(s.settings.timezone),
      ]);
      return {
        day: s.day,
        pending: { review: s.due, new: s.new, total: s.due + s.new },
        studiedMs: s.studiedMs,
        reviewsToday: s.doneReview + s.doneNew,
        attemptsToday,
        planDoneToday,
        xp,
        streak,
        // Cards + prática + simulados finalizados hoje + sessões: fontes disjuntas (sem contagem dupla).
        studyGoal: {
          targetMin: s.settings.dailyStudyGoalMin,
          doneMs: s.studiedMs + practice + exams + sessions,
        },
      };
    },
  };
}
