import type { CreateNote, Note, NoteSummary, NotesPage, NotesQuery, UpdateNote } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { normalizeTagName } from '../tags/repository.js';
import { createNotesRepository } from './repository.js';

type Repo = ReturnType<typeof createNotesRepository>;
type SummaryRow = Awaited<ReturnType<Repo['list']>>['items'][number];

const toSummary = (n: SummaryRow): NoteSummary => ({
  id: n.id,
  title: n.title,
  updatedAt: n.updatedAt.toISOString(),
  topicIds: n.topics.map((t) => t.topicId),
  tags: n.tags.map((t) => t.tag.name).sort(),
});

export function createNotesService(prisma: PrismaClient) {
  const repo = createNotesRepository(prisma);

  async function assertTopicsExist(topicIds: string[] | undefined): Promise<void> {
    if (!topicIds?.length) return;
    const unique = new Set(topicIds);
    if ((await repo.existingTopicCount([...unique])) !== unique.size) {
      throw new AppError(400, 'invalid_topic');
    }
  }

  async function subtreeIds(topicId: string): Promise<string[]> {
    const trackId = await repo.topicTrackId(topicId);
    if (!trackId) return [];
    const children = new Map<string, string[]>();
    for (const e of await repo.trackEdges(trackId)) {
      if (!e.parentId) continue;
      children.set(e.parentId, [...(children.get(e.parentId) ?? []), e.id]);
    }
    const result = [topicId];
    for (let i = 0; i < result.length; i++) result.push(...(children.get(result[i]!) ?? []));
    return result;
  }

  async function getNote(id: string): Promise<Note> {
    const n = await repo.findById(id);
    if (!n) throw notFound();
    return {
      ...toSummary(n),
      bodyMd: n.bodyMd,
      createdAt: n.createdAt.toISOString(),
      cardCount: await repo.cardCount(id),
    };
  }

  return {
    async list(q: NotesQuery): Promise<NotesPage> {
      const topicIdSets: string[][] = [];
      if (q.trackId) topicIdSets.push(await repo.trackTopicIds(q.trackId));
      if (q.topicId) topicIdSets.push(await subtreeIds(q.topicId));
      const { items, total } = await repo.list(
        { topicIdSets, tag: q.tag ? normalizeTagName(q.tag) : undefined },
        (q.page - 1) * q.pageSize,
        q.pageSize,
      );
      return { items: items.map(toSummary), page: q.page, pageSize: q.pageSize, total };
    },

    get: getNote,

    async create(input: CreateNote): Promise<Note> {
      await assertTopicsExist(input.topicIds);
      return getNote(await repo.create(input));
    },

    async update(id: string, input: UpdateNote): Promise<Note> {
      if (!(await repo.findById(id))) throw notFound();
      await assertTopicsExist(input.topicIds);
      await repo.update(id, input);
      return getNote(id);
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.softDelete(id))) throw notFound();
    },
  };
}
