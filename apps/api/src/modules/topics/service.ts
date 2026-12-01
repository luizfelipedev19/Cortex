import type { CreateTopic, Topic, UpdateTopic } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { createTopicsRepository } from './repository.js';

export function createTopicsService(prisma: PrismaClient) {
  const repo = createTopicsRepository(prisma);

  async function assertDomain(domainId: string, trackId: string): Promise<void> {
    const domain = await repo.findDomain(domainId);
    if (!domain || domain.trackId !== trackId) throw new AppError(400, 'invalid_domain');
  }

  // O pai precisa ser da mesma trilha e não pode ser o próprio tópico nem um descendente dele.
  async function assertParent(parentId: string, trackId: string, selfId?: string): Promise<void> {
    const parent = await repo.findById(parentId);
    if (!parent || parent.trackId !== trackId) throw new AppError(400, 'invalid_parent');
    if (!selfId) return;
    const parentOf = new Map((await repo.edges(trackId)).map((e) => [e.id, e.parentId]));
    for (let cur: string | null | undefined = parentId; cur; cur = parentOf.get(cur)) {
      if (cur === selfId) throw new AppError(400, 'invalid_parent');
    }
  }

  return {
    async listByTrack(trackId: string): Promise<{ items: Topic[] }> {
      if (!(await repo.trackExists(trackId))) throw notFound();
      return { items: await repo.listByTrack(trackId) };
    },

    async create(input: CreateTopic): Promise<Topic> {
      if (!(await repo.trackExists(input.trackId))) throw notFound();
      const parentId = input.parentId ?? null;
      if (input.domainId) await assertDomain(input.domainId, input.trackId);
      if (parentId) await assertParent(parentId, input.trackId);
      return repo.create({
        trackId: input.trackId,
        domainId: input.domainId ?? null,
        parentId,
        name: input.name,
        position: await repo.countSiblings(input.trackId, parentId),
      });
    },

    async update(id: string, input: UpdateTopic): Promise<Topic> {
      const topic = await repo.findById(id);
      if (!topic) throw notFound();
      if (input.domainId) await assertDomain(input.domainId, topic.trackId);
      if (input.parentId) await assertParent(input.parentId, topic.trackId, id);
      return repo.update(id, input);
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.findById(id))) throw notFound();
      if ((await repo.countChildren(id)) > 0) throw new AppError(409, 'topic_has_children');
      await repo.remove(id);
    },
  };
}
