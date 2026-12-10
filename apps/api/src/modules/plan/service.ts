import { buildStudyPlan, localDayKey, rescheduleOverdue } from '@cortex/shared';
import type { ClearPlanScope, GeneratePlan, Overdue, Reschedule, RescheduleResponse, GeneratePlanResponse, PlanItem, PlanKind, PlanQuery } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { getSettings } from '../settings/service.js';
import { createStatsService } from '../stats/service.js';
import { currentUserId } from '../../lib/tenant.js';

const asDate = (d: string) => new Date(`${d}T00:00:00.000Z`);

type Row = {
  id: string;
  trackId: string;
  date: Date;
  kind: string;
  topicId: string | null;
  title: string;
  minutes: number;
  doneAt: Date | null;
};

const toItem = (r: Row): PlanItem => ({
  id: r.id,
  trackId: r.trackId,
  date: r.date.toISOString().slice(0, 10),
  kind: r.kind as PlanKind,
  topicId: r.topicId,
  title: r.title,
  minutes: r.minutes,
  doneAt: r.doneAt?.toISOString() ?? null,
});

export function createPlanService(prisma: PrismaClient) {
  const stats = createStatsService(prisma);

  return {
    async list(q: PlanQuery): Promise<PlanItem[]> {
      const rows = await prisma.planItem.findMany({
        where: { ...(q.trackId ? { trackId: q.trackId } : {}), date: { gte: asDate(q.from), lte: asDate(q.to) } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toItem);
    },

    /** Recria os itens de hoje em diante que ainda não foram feitos; o que já foi concluído fica. */
    async generate(trackId: string, input: GeneratePlan): Promise<GeneratePlanResponse> {
      const track = await prisma.track.findUnique({ where: { id: trackId }, select: { examDate: true } });
      if (!track) throw notFound();
      if (!track.examDate) throw new AppError(400, 'no_exam_date');

      const [progress, settings, questionCount] = await Promise.all([
        stats.progress(trackId),
        getSettings(prisma),
        prisma.question.count({ where: { deletedAt: null, topic: { trackId } } }),
      ]);
      const today = localDayKey(new Date(), settings.timezone);
      const examDate = track.examDate.toISOString().slice(0, 10);
      if (examDate <= today) throw new AppError(400, 'exam_in_past');

      // Só folhas: um tema-pai e seus filhos contariam o mesmo conteúdo duas vezes.
      const parents = new Set(progress.topics.map((t) => t.parentId).filter((p): p is string => !!p));
      const leaves = progress.topics.filter((t) => !parents.has(t.topicId));
      const perDomain = new Map<string | null, number>();
      for (const t of leaves) perDomain.set(t.domainId, (perDomain.get(t.domainId) ?? 0) + 1);
      const domainWeight = new Map(progress.domains.map((d) => [d.domainId, d.weightPercent]));
      const avg = progress.domains.length
        ? progress.domains.reduce((n, d) => n + d.weightPercent, 0) / progress.domains.length
        : 10;
      const weak = new Set(progress.weakTopics);

      const plan = buildStudyPlan({
        today,
        examDate,
        dailyMinutes: input.dailyMinutes,
        weekdays: input.weekdays,
        questionCount,
        topics: leaves.map((t) => ({
          id: t.topicId,
          name: t.name,
          weight: (domainWeight.get(t.domainId) ?? avg) / (perDomain.get(t.domainId) ?? 1),
          status: t.status,
          weak: weak.has(t.topicId),
        })),
      });

      await prisma.$transaction(async (tx) => {
        await tx.planItem.deleteMany({ where: { trackId, date: { gte: asDate(today) }, doneAt: null } });
        const kept = await tx.planItem.findMany({
          where: { trackId, date: { gte: asDate(today) } },
          select: { date: true, kind: true, topicId: true },
        });
        const key = (d: string, k: string, t: string | null) => `${d}|${k}|${t ?? ''}`;
        const done = new Set(kept.map((k) => key(k.date.toISOString().slice(0, 10), k.kind, k.topicId)));
        const fresh = plan.items.filter((i) => !done.has(key(i.date, i.kind, i.topicId)));
        if (fresh.length) {
          await tx.planItem.createMany({
            data: fresh.map((i) => ({
              userId: currentUserId(),
              trackId,
              date: asDate(i.date),
              kind: i.kind,
              topicId: i.topicId,
              title: i.title.slice(0, 300),
              minutes: i.minutes,
            })),
          });
        }
      });

      const items = await this.list({ trackId, from: today, to: examDate });
      return {
        items,
        skippedTopics: plan.skippedTopics,
        studyDays: plan.studyDays,
        needsQuestions: plan.needsQuestions,
      };
    },

    /** Tarefas de dias passados que ainda não foram feitas. */
    async overdue(): Promise<Overdue> {
      const settings = await getSettings(prisma);
      const today = localDayKey(new Date(), settings.timezone);
      const rows = await prisma.planItem.findMany({ where: { doneAt: null, date: { lt: asDate(today) } }, select: { minutes: true } });
      return { count: rows.length, minutes: rows.reduce((n, r) => n + r.minutes, 0) };
    },

    /**
     * Redistribui as tarefas atrasadas nos próximos dias de estudo, na mesma ordem, sem passar da data da prova da trilha.
     * Limite diário: o informado, ou a meta de estudo, ou 60 min. Dias de estudo: os informados, ou os que o cronograma já usa.
     */
    async reschedule(input: Reschedule): Promise<RescheduleResponse> {
      const settings = await getSettings(prisma);
      const today = localDayKey(new Date(), settings.timezone);
      const todayDate = asDate(today);
      const overdue = await prisma.planItem.findMany({
        where: { doneAt: null, date: { lt: todayDate } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, trackId: true, minutes: true, track: { select: { examDate: true } } },
      });
      if (overdue.length === 0) return { moved: 0, unplaced: 0, endDate: null };

      const recent = new Date(todayDate.getTime() - 28 * 86_400_000);
      const around = await prisma.planItem.findMany({ where: { date: { gte: recent } }, select: { date: true, minutes: true, doneAt: true } });
      const load = new Map<string, number>();
      const seenDays = new Set<number>();
      for (const r of around) {
        seenDays.add(r.date.getUTCDay());
        if (r.date >= todayDate && r.doneAt === null) {
          const k = r.date.toISOString().slice(0, 10);
          load.set(k, (load.get(k) ?? 0) + r.minutes);
        }
      }
      const weekdays = input.weekdays ?? (seenDays.size > 0 ? [...seenDays] : [1, 2, 3, 4, 5]);
      const dailyMinutes = input.dailyMinutes ?? (settings.dailyStudyGoalMin >= 15 ? settings.dailyStudyGoalMin : 60);

      // Uma trilha por vez (cada uma com a sua data de prova), dividindo o mesmo mapa de carga por dia.
      const byTrack = new Map<string, typeof overdue>();
      for (const o of overdue) byTrack.set(o.trackId, [...(byTrack.get(o.trackId) ?? []), o]);
      const moves: { id: string; date: string }[] = [];
      let unplaced = 0;
      for (const items of byTrack.values()) {
        const exam = items[0]!.track.examDate?.toISOString().slice(0, 10) ?? null;
        const r = rescheduleOverdue({ overdue: items, load, today, dailyMinutes, weekdays, endBy: exam });
        for (const m of r.moves) load.set(m.date, (load.get(m.date) ?? 0) + (items.find((i) => i.id === m.id)?.minutes ?? 0));
        moves.push(...r.moves);
        unplaced += r.unplaced.length;
      }
      await prisma.$transaction(async (tx) => {
        for (const m of moves) await tx.planItem.updateMany({ where: { id: m.id, doneAt: null }, data: { date: asDate(m.date) } });
      });
      const endDate = moves.length ? moves.map((m) => m.date).sort().at(-1)! : null;
      return { moved: moves.length, unplaced, endDate };
    },

    async setDone(id: string, done: boolean): Promise<PlanItem> {
      const { count } = await prisma.planItem.updateMany({
        where: { id },
        data: { doneAt: done ? new Date() : null },
      });
      if (count === 0) throw notFound();
      return toItem(await prisma.planItem.findUniqueOrThrow({ where: { id } }));
    },

    /**
     * Apaga tarefas de uma trilha. `pending` (padrão): o que não foi feito de hoje em diante; `overdue`: o que ficou para
     * trás sem fazer; `all`: o cronograma inteiro, inclusive o que já foi concluído.
     */
    async clear(trackId: string, scope: ClearPlanScope = 'pending'): Promise<void> {
      const settings = await getSettings(prisma);
      const today = asDate(localDayKey(new Date(), settings.timezone));
      const where =
        scope === 'all'
          ? { trackId }
          : scope === 'overdue'
            ? { trackId, date: { lt: today }, doneAt: null }
            : { trackId, date: { gte: today }, doneAt: null };
      await prisma.planItem.deleteMany({ where });
    },

    /** Apaga uma tarefa avulsa. */
    async removeItem(id: string): Promise<void> {
      const { count } = await prisma.planItem.deleteMany({ where: { id } });
      if (count === 0) throw notFound();
    },

    /** Apaga as tarefas atrasadas de todas as trilhas. */
    async clearOverdue(): Promise<{ removed: number }> {
      const settings = await getSettings(prisma);
      const today = asDate(localDayKey(new Date(), settings.timezone));
      const { count } = await prisma.planItem.deleteMany({ where: { date: { lt: today }, doneAt: null } });
      return { removed: count };
    },
  };
}
