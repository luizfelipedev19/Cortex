import {
  localDayKey,
  localDayRangeUtc,
  sm2,
  type AnswerBody,
  type AnswerResponse,
  type CardState,
  type CardType,
  type QueueResponse,
  type ReviewVariant,
  type Settings,
} from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { getSettings } from '../settings/service.js';
import { reviewRepository as repo } from './repository.js';
import { currentUserId } from '../../lib/tenant.js';

const MAX_RESPONSE_MS = 300_000;

// study_day é gravado como Date UTC à meia-noite do dia local.
export const studyDayDate = (dayKey: string): Date => new Date(`${dayKey}T00:00:00Z`);

export interface DayState {
  settings: Settings;
  day: string;
  dayEnd: Date;
  doneReview: number;
  doneNew: number;
  studiedMs: number;
  remReview: number;
  remNew: number;
  due: number;
  new: number;
}

// Saldo do dia e pendentes já descontando os limites. Usado pela fila e pelo dashboard.
export async function loadDayState(prisma: PrismaClient, now = new Date()): Promise<DayState> {
  const settings = await getSettings(prisma);
  const day = localDayKey(now, settings.timezone);
  const dayEnd = localDayRangeUtc(day, settings.timezone).end;
  const [done, totalDue, totalNew] = await Promise.all([
    repo.doneToday(prisma, studyDayDate(day)),
    repo.countDue(prisma, 'review', dayEnd),
    repo.countDue(prisma, 'new', dayEnd),
  ]);
  const remReview = Math.max(0, settings.dailyReviewLimit - done.doneReview);
  const remNew = Math.max(0, settings.dailyNewLimit - done.doneNew);
  return {
    settings,
    day,
    dayEnd,
    ...done,
    remReview,
    remNew,
    due: Math.min(remReview, totalDue),
    new: Math.min(remNew, totalNew),
  };
}

export function createReviewService(prisma: PrismaClient) {
  return {
    async queue(limit: number): Promise<QueueResponse> {
      const s = await loadDayState(prisma);
      const due = await repo.dueItems(prisma, 'review', s.dayEnd, Math.min(s.remReview, limit));
      const fresh = await repo.dueItems(
        prisma,
        'new',
        s.dayEnd,
        Math.min(s.remNew, limit - due.length),
      );
      const batch = [...due, ...fresh];
      const cards = new Map(
        (await repo.cardsByIds(prisma, [...new Set(batch.map((i) => i.cardId))])).map((c) => [
          c.id,
          c,
        ]),
      );

      const items: QueueResponse['items'] = [];
      for (const i of batch) {
        const c = cards.get(i.cardId);
        if (!c) continue;
        items.push({
          itemId: i.id,
          cardId: i.cardId,
          variant: i.variant as ReviewVariant,
          type: c.type as CardType,
          state: i.state as CardState,
          frontMd: c.frontMd,
          backMd: c.backMd,
        });
      }

      return {
        day: s.day,
        counts: {
          due: s.due,
          new: s.new,
          doneReview: s.doneReview,
          doneNew: s.doneNew,
          reviewLimit: s.settings.dailyReviewLimit,
          newLimit: s.settings.dailyNewLimit,
        },
        items,
      };
    },

    async answer(itemId: string, body: AnswerBody): Promise<AnswerResponse> {
      const now = new Date();

      return prisma.$transaction(async (tx) => {
        const item = await repo.findItem(tx, itemId);
        if (!item) throw notFound();
        if (item.deletedAt !== null || (item.state !== 'new' && item.state !== 'review')) {
          throw new AppError(409, 'item_not_reviewable');
        }
        // Só itens na fila de hoje (mesmo critério da fila); barra reenvio serializado.
        const { timezone } = await getSettings(tx);
        const dayKey = localDayKey(now, timezone);
        const dayEnd = localDayRangeUtc(dayKey, timezone).end;
        if (item.nextReview >= dayEnd) throw new AppError(409, 'item_not_due');

        const next = sm2(
          { ease: item.ease, intervalDays: item.intervalDays, repetitions: item.repetitions },
          body.rating,
          now,
        );

        // Otimista: duplo clique ou duas abas não aplicam a mesma resposta duas vezes.
        const { count } = await tx.reviewItem.updateMany({
          where: { id: itemId, updatedAt: item.updatedAt },
          data: {
            ease: next.ease,
            intervalDays: next.intervalDays,
            repetitions: next.repetitions,
            nextReview: next.nextReview,
            state: 'review',
            lastReviewedAt: now,
          },
        });
        if (count === 0) throw new AppError(409, 'stale_item');

        await tx.cardReview.create({
          data: {
            userId: currentUserId(),
            cardId: item.cardId,
            reviewItemId: itemId,
            rating: body.rating,
            responseMs: Math.min(body.responseMs, MAX_RESPONSE_MS),
            reviewedAt: now,
            intervalBefore: item.intervalDays,
            intervalAfter: next.intervalDays,
            wasNew: item.state === 'new',
            studyDay: studyDayDate(dayKey),
          },
        });

        return {
          item: {
            id: itemId,
            state: 'review',
            ease: next.ease,
            intervalDays: next.intervalDays,
            repetitions: next.repetitions,
            nextReview: next.nextReview.toISOString(),
          },
        };
      });
    },
  };
}
