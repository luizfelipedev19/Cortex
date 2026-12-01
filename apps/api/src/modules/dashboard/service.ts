import { computeStreak, type DashboardToday } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { reviewRepository } from '../review/repository.js';
import { loadDayState } from '../review/service.js';

export function createDashboardService(prisma: PrismaClient) {
  return {
    async today(): Promise<DashboardToday> {
      const s = await loadDayState(prisma);
      const days = (await reviewRepository.streakDays(prisma)).map((d) =>
        d.toISOString().slice(0, 10),
      );
      return {
        day: s.day,
        pending: { review: s.due, new: s.new, total: s.due + s.new },
        studiedMs: s.studiedMs,
        reviewsToday: s.doneReview + s.doneNew,
        streak: computeStreak(days, s.day),
      };
    },
  };
}
