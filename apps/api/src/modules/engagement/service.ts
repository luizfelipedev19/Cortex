import {
  ACHIEVEMENTS,
  computeStreak,
  localDayKey,
  localDayRangeUtc,
  computeXp,
  longestStreak,
  progressOf,
  type AchievementsCheckResponse,
  type AchievementsResponse,
  type ActivityResponse,
  type EngagementMetrics,
  type ProfileStats,
  type WeeklySummary,
} from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';
import { studyDayDate } from '../review/service.js';
import { getSettings } from '../settings/service.js';
import { createEngagementRepository } from './repository.js';

const DAY_MS = 86_400_000;
const addDays = (key: string, n: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function createEngagementService(prisma: PrismaClient) {
  const repo = createEngagementRepository(prisma);

  /** Dias com qualquer atividade de estudo (cards, questões, sessões, simulados e plano), mais recentes primeiro. */
  async function activeDayKeys(tz: string): Promise<string[]> {
    const [study, exams, plan] = await Promise.all([repo.studyDays(), repo.examFinishTimes(), repo.planDoneTimes()]);
    const set = new Set(study.map((d) => d.toISOString().slice(0, 10)));
    for (const t of [...exams, ...plan]) set.add(localDayKey(t, tz));
    return [...set].sort().reverse();
  }

  /** Totais e dias ativos numa leitura só: quem precisa de mais de um número calcula isto uma vez por requisição. */
  async function snapshot(tz: string): Promise<{ metrics: EngagementMetrics; days: string[] }> {
    const [t, days] = await Promise.all([repo.totals(), activeDayKeys(tz)]);
    const metrics: EngagementMetrics = {
      reviews: t.reviews,
      attempts: t.attempts,
      correctAttempts: t.correct,
      examsFinished: t.exams,
      examsPassed: t.passed,
      bestStreak: longestStreak(days),
      studyMs: t.studyMs,
      notes: t.notes,
      planDone: t.planDone,
    };
    return { metrics, days };
  }

  /** Registra as conquistas atingidas que ainda não estavam salvas; devolve as novas e o conjunto salvo. */
  async function check(tz: string) {
    const [{ metrics: m, days }, stored] = await Promise.all([snapshot(tz), repo.storedAchievements()]);
    const have = new Map(stored.map((s) => [s.code, s.unlockedAt]));
    const newly: AchievementsCheckResponse['newlyUnlocked'] = [];
    for (const def of ACHIEVEMENTS) {
      if (have.has(def.code) || !progressOf(def, m).unlocked) continue;
      try {
        const row = await repo.unlock(def.code);
        have.set(def.code, row.unlockedAt);
        newly.push({ code: def.code, title: def.title, tier: def.tier });
      } catch (e) {
        // Outra requisição desbloqueou a mesma conquista ao mesmo tempo: já está salva.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    return { metrics: m, days, stored: have, newly };
  }

  function buildList(m: EngagementMetrics, stored: Map<string, Date>): AchievementsResponse {
    const items = ACHIEVEMENTS.map((def) => {
      const p = progressOf(def, m);
      // Tempo de estudo vem em ms; a tela mostra em minutos.
      const unit = def.metric === 'studyMs' ? 60_000 : 1;
      return {
        code: def.code,
        title: def.title,
        description: def.description,
        tier: def.tier,
        progress: Math.floor(p.progress / unit),
        target: Math.floor(def.target / unit),
        unlockedAt: stored.get(def.code)?.toISOString() ?? null,
      };
    });
    return { items, unlocked: items.filter((i) => i.unlockedAt !== null).length, total: items.length };
  }

  return {
    activeDayKeys,

    /** XP total da conta. */
    async xp(tz: string): Promise<number> {
      return computeXp((await snapshot(tz)).metrics);
    },

    async streak(today: string, tz: string): Promise<number> {
      return computeStreak(await activeDayKeys(tz), today);
    },

    /** Confere as conquistas e já devolve o XP: a tela avisa de nível novo sem outra ida ao servidor. */
    async check(): Promise<AchievementsCheckResponse> {
      const { timezone } = await getSettings(prisma);
      const r = await check(timezone);
      return { newlyUnlocked: r.newly, xp: computeXp(r.metrics) };
    },

    /** XP e sequência com uma única leitura dos dados (início). */
    async streakAndXp(today: string, tz: string): Promise<{ xp: number; streak: number }> {
      const { metrics: m, days } = await snapshot(tz);
      return { xp: computeXp(m), streak: computeStreak(days, today) };
    },

    /** XP, sequência e resumo da semana com uma leitura só (ranking de amigos). */
    async summary(today: string, tz: string) {
      const { metrics: m, days } = await snapshot(tz);
      return { xp: computeXp(m), streak: computeStreak(days, today), week: await this.weekly(days) };
    },

    /** Conquistas e XP juntos, sem calcular as métricas duas vezes (coleção do gato). */
    async listWithXp(): Promise<AchievementsResponse & { xp: number }> {
      const { timezone } = await getSettings(prisma);
      const { metrics: m, stored } = await check(timezone);
      return { ...buildList(m, stored), xp: computeXp(m) };
    },

    async list(): Promise<AchievementsResponse> {
      const { timezone } = await getSettings(prisma);
      const { metrics: m, stored } = await check(timezone);
      return buildList(m, stored);
    },

    /** Números do perfil: totais de sempre, sequência recorde e as últimas medalhas. */
    async profileStats(): Promise<ProfileStats> {
      const { timezone } = await getSettings(prisma);
      const { metrics: m, stored } = await check(timezone);
      const me = await prisma.user.findUniqueOrThrow({
        where: { id: currentUserId() },
        select: { createdAt: true },
      });
      const defs = new Map(ACHIEVEMENTS.map((a) => [a.code, a]));
      const recent = [...stored]
        .sort((a, b) => b[1].getTime() - a[1].getTime())
        .slice(0, 8)
        .flatMap(([code]) => {
          const d = defs.get(code);
          return d ? [{ code, title: d.title, tier: d.tier }] : [];
        });
      return {
        memberSince: me.createdAt.toISOString(),
        studyMs: m.studyMs,
        reviews: m.reviews,
        attempts: m.attempts,
        correctAttempts: m.correctAttempts,
        examsFinished: m.examsFinished,
        bestStreak: m.bestStreak,
        xp: computeXp(m),
        achievementsUnlocked: stored.size,
        achievementsTotal: ACHIEVEMENTS.length,
        recent,
      };
    },

    /** Minutos de estudo por dia nos últimos `days` dias (só dias com atividade). */
    async activity(days: number): Promise<ActivityResponse> {
      const { timezone } = await getSettings(prisma);
      const today = localDayKey(new Date(), timezone);
      const from = addDays(today, -(days - 1));
      const [daily, exams] = await Promise.all([
        repo.dailyMs(studyDayDate(from)),
        repo.examDurations(localDayRangeUtc(from, timezone).start),
      ]);
      const byDay = new Map<string, number>();
      for (const r of daily) byDay.set(r.d.toISOString().slice(0, 10), (byDay.get(r.d.toISOString().slice(0, 10)) ?? 0) + r.ms);
      for (const e of exams) {
        const key = localDayKey(e.t, timezone);
        byDay.set(key, (byDay.get(key) ?? 0) + e.ms);
      }
      const items = [...byDay]
        .filter(([date, ms]) => date >= from && date <= today && ms > 0)
        .map(([date, ms]) => ({ date, ms: Math.round(ms) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      return { from, to: today, items };
    },

    /** Últimos 7 dias (incluindo hoje) contra os 7 anteriores. */
    async weekly(knownDays?: string[]): Promise<WeeklySummary> {
      const { timezone } = await getSettings(prisma);
      const today = localDayKey(new Date(), timezone);
      const from = addDays(today, -6);
      const prevTo = addDays(from, -1);
      const prevFrom = addDays(prevTo, -6);
      const win = (a: string, b: string) =>
        repo.window(
          studyDayDate(a),
          studyDayDate(b),
          localDayRangeUtc(a, timezone).start,
          localDayRangeUtc(b, timezone).end,
        );
      const [current, previous, days] = await Promise.all([
        win(from, today),
        win(prevFrom, prevTo),
        knownDays ?? activeDayKeys(timezone),
      ]);
      const countDays = (a: string, b: string) => days.filter((d) => d >= a && d <= b).length;
      return {
        from,
        to: today,
        current: { ...current, activeDays: countDays(from, today) },
        previous: { ...previous, activeDays: countDays(prevFrom, prevTo) },
      };
    },
  };
}
