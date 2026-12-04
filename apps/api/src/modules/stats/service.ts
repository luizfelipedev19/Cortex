import {
  deriveTopicStatus,
  localDayKey,
  weakTopics,
  type ExamsEvolution,
  type ProgressResponse,
  type TopicStatus,
} from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { effectiveDomainMap } from '../../lib/topic-domain.js';
import { getSettings } from '../settings/service.js';
import { createStatsRepository } from './repository.js';

export const MAX_TOPICS = 2000;
const DAY_MS = 86_400_000;
const round1 = (n: number): number => Math.round(n * 10) / 10;

export function createStatsService(prisma: PrismaClient) {
  const repo = createStatsRepository(prisma);

  return {
    async progress(trackId: string): Promise<ProgressResponse> {
      const track = await repo.findTrack(trackId);
      if (!track) throw notFound();
      if ((await repo.countTopics(trackId)) > MAX_TOPICS) throw new AppError(400, 'too_many_topics');

      const [topics, domains, qAgg, cAgg, sAgg, lastExam, settings] = await Promise.all([
        repo.topics(trackId),
        repo.domains(trackId),
        repo.questionAgg(trackId),
        repo.cardAgg(trackId),
        repo.studyAgg(trackId),
        repo.finishedExams(trackId, 1),
        getSettings(prisma),
      ]);
      const qBy = new Map(qAgg.map((r) => [r.topicId, r]));
      const cBy = new Map(cAgg.map((r) => [r.topicId, r]));
      const sBy = new Map(sAgg.map((r) => [r.topicId, r.studyMs]));
      const domainOf = effectiveDomainMap(topics);

      const rows = topics.map((t) => {
        const q = qBy.get(t.id);
        const c = cBy.get(t.id);
        const questions = {
          total: q?.total ?? 0,
          attempted: q?.attempted ?? 0,
          attempts: q?.attempts ?? 0,
          correct: q?.correct ?? 0,
          lastCorrect: q?.lastCorrect ?? 0,
        };
        const cards = {
          total: c?.total ?? 0,
          reviewed: c?.reviewed ?? 0,
          mature: c?.mature ?? 0,
          inReview: c?.inReview ?? 0,
        };
        const studyMs = sBy.get(t.id) ?? 0;
        const autoStatus = deriveTopicStatus({ questions, cards, studyMs });
        const override = (t.statusOverride ?? null) as TopicStatus | null;
        const out: ProgressResponse['topics'][number] = {
          topicId: t.id,
          parentId: t.parentId,
          domainId: domainOf.get(t.id) ?? null,
          name: t.name,
          status: override ?? autoStatus,
          autoStatus,
          statusOverride: override,
          questions: {
            ...questions,
            coveragePct: questions.total ? round1((questions.attempted / questions.total) * 100) : 0,
            accuracy: questions.attempted ? questions.lastCorrect / questions.attempted : null,
          },
          cards: {
            total: cards.total,
            reviewed: cards.reviewed,
            mature: cards.mature,
            maturePct: cards.total ? round1((cards.mature / cards.total) * 100) : 0,
          },
          studyMs,
        };
        return { out, questions, cards };
      });

      const totals = new Map<string | null, { questions: number; cards: number }>();
      for (const r of rows) {
        const cur = totals.get(r.out.domainId) ?? { questions: 0, cards: 0 };
        cur.questions += r.questions.total;
        cur.cards += r.cards.total;
        totals.set(r.out.domainId, cur);
      }
      const domainRows: ProgressResponse['domains'] = domains.map((d) => ({
        domainId: d.id,
        name: d.name,
        weightPercent: d.weightPercent,
        questions: totals.get(d.id)?.questions ?? 0,
        cards: totals.get(d.id)?.cards ?? 0,
      }));
      const orphan = totals.get(null);
      if (orphan) domainRows.push({ domainId: null, name: 'Sem domínio', weightPercent: 0, ...orphan });

      const today = localDayKey(new Date(), settings.timezone);
      const examDay = track.examDate ? track.examDate.toISOString().slice(0, 10) : null;
      const last = lastExam[0];

      return {
        track: {
          examDate: examDay,
          daysToExam: examDay ? Math.round((Date.parse(examDay) - Date.parse(today)) / DAY_MS) : null,
          targetScore: track.targetScore,
          passScore: track.passScore,
          lastScore:
            last?.finishedAt && last.scoreScaled !== null && last.scorePct !== null && last.passed !== null
              ? {
                  scaled: last.scoreScaled,
                  pct: last.scorePct,
                  passed: last.passed,
                  scaleMin: last.scaleMin,
                  scaleMax: last.scaleMax,
                  finishedAt: last.finishedAt.toISOString(),
                }
              : null,
        },
        domains: domainRows,
        topics: rows.map((r) => r.out),
        weakTopics: weakTopics(
          rows.map((r) => ({
            topicId: r.out.topicId,
            attempted: r.questions.attempted,
            lastCorrect: r.questions.lastCorrect,
          })),
        ),
      };
    },

    async examsEvolution(trackId: string, limit: number): Promise<ExamsEvolution> {
      if (!(await repo.findTrack(trackId))) throw notFound();
      // Os `limit` mais recentes, devolvidos em ordem crescente.
      const exams = (await repo.finishedExams(trackId, limit)).reverse();
      const items: ExamsEvolution['items'] = [];
      for (const e of exams) {
        if (!e.finishedAt || e.scoreScaled === null || e.scorePct === null || e.passed === null) continue;
        items.push({
          examId: e.id,
          finishedAt: e.finishedAt.toISOString(),
          mode: e.mode as ExamsEvolution['items'][number]['mode'],
          questionCount: e.questionCount,
          pct: e.scorePct,
          scaled: e.scoreScaled,
          scaleMin: e.scaleMin,
          scaleMax: e.scaleMax,
          passScore: e.passScore,
          passed: e.passed,
        });
      }
      return { items };
    },
  };
}
