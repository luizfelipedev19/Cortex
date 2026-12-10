import type { PrismaClient } from '../../generated/prisma/client.js';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Tudo o que a pessoa criou, em JSON legível. Nunca inclui senha, chave de IA, links de e-mail nem imagens
 * (as imagens ficam no servidor e as notas só as referenciam). `prisma` é o cliente com escopo do usuário.
 */
export function createExportService(prisma: PrismaClient) {
  return {
    async build(account: { email: string; displayName: string; headline: string | null }) {
      const [tracks, folders, notes, cards, questions, plan, sessions, settings] = await Promise.all([
        prisma.track.findMany({
          include: { domains: true, topics: { orderBy: { position: 'asc' } } },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.folder.findMany({ orderBy: { createdAt: 'asc' } }),
        prisma.note.findMany({
          where: { deletedAt: null },
          include: { tags: { select: { tag: { select: { name: true } } } }, topics: { select: { topicId: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.card.findMany({
          where: { deletedAt: null },
          include: { tags: { select: { tag: { select: { name: true } } } } },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.question.findMany({
          where: { deletedAt: null },
          include: {
            options: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
            tags: { select: { tag: { select: { name: true } } } },
          },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.planItem.findMany({ orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
        prisma.studySession.findMany({ orderBy: { startedAt: 'asc' } }),
        prisma.setting.findMany(),
      ]);

      return {
        app: 'Cortexo',
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        account: { email: account.email, displayName: account.displayName, headline: account.headline },
        tracks: tracks.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          examDate: day(t.examDate),
          domains: t.domains.map((d) => ({ id: d.id, name: d.name, weightPercent: d.weightPercent })),
          topics: t.topics.map((x) => ({ id: x.id, name: x.name, parentId: x.parentId, domainId: x.domainId, position: x.position })),
        })),
        folders: folders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, color: f.color, icon: f.icon })),
        notes: notes.map((n) => ({
          id: n.id,
          title: n.title,
          bodyMd: n.bodyMd,
          folderId: n.folderId,
          topicIds: n.topics.map((t) => t.topicId),
          tags: n.tags.map((t) => t.tag.name).sort(),
          pinned: n.pinnedAt !== null,
          createdAt: iso(n.createdAt),
          updatedAt: iso(n.updatedAt),
        })),
        cards: cards.map((c) => ({
          id: c.id,
          type: c.type,
          frontMd: c.frontMd,
          backMd: c.backMd,
          noteId: c.noteId,
          topicId: c.topicId,
          tags: c.tags.map((t) => t.tag.name).sort(),
          createdAt: iso(c.createdAt),
        })),
        questions: questions.map((q) => ({
          id: q.id,
          type: q.type,
          statementMd: q.statementMd,
          explanationMd: q.explanationMd,
          answerMd: q.answerMd,
          difficulty: q.difficulty,
          weight: q.weight,
          source: q.source,
          year: q.year,
          topicId: q.topicId,
          noteId: q.noteId,
          tags: q.tags.map((t) => t.tag.name).sort(),
          options: q.options.map((o) => ({ text: o.textMd, correct: o.isCorrect })),
          createdAt: iso(q.createdAt),
        })),
        plan: plan.map((p) => ({ date: day(p.date), kind: p.kind, title: p.title, minutes: p.minutes, topicId: p.topicId, trackId: p.trackId, done: p.doneAt !== null })),
        studySessions: sessions.map((s) => ({ startedAt: iso(s.startedAt), durationSeconds: s.durationS, trackId: s.trackId, topicId: s.topicId, note: s.note })),
        settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
      };
    },
  };
}
