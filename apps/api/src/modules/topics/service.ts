import type { CreateTopic, Topic, TopicStatus, UpdateTopic } from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { createTopicsRepository } from './repository.js';

type Repo = ReturnType<typeof createTopicsRepository>;

// A coluna é texto no banco; o PATCH só grava valores do enum, então o cast é seguro.
const toTopic = (t: { statusOverride: string | null } & Omit<Topic, 'statusOverride'>): Topic => ({
  ...t,
  statusOverride: t.statusOverride as TopicStatus | null,
});

export function createTopicsService(prisma: PrismaClient) {
  const repo = createTopicsRepository(prisma);

  async function assertDomain(r: Repo, domainId: string, trackId: string): Promise<void> {
    const domain = await r.findDomain(domainId);
    if (!domain || domain.trackId !== trackId) throw new AppError(400, 'invalid_domain');
  }

  // O pai precisa ser da mesma trilha e não pode ser o próprio tópico nem um descendente dele.
  async function assertParent(r: Repo, parentId: string, trackId: string, selfId?: string): Promise<void> {
    const parent = await r.findById(parentId);
    if (!parent || parent.trackId !== trackId) throw new AppError(400, 'invalid_parent');
    if (!selfId) return;
    const parentOf = new Map((await r.edges(trackId)).map((e) => [e.id, e.parentId]));
    // visited: termina mesmo se já existir um ciclo nos dados.
    const visited = new Set<string>();
    for (let cur: string | null | undefined = parentId; cur && !visited.has(cur); cur = parentOf.get(cur)) {
      if (cur === selfId) throw new AppError(400, 'invalid_parent');
      visited.add(cur);
    }
  }

  // Deadlock/falha de serialização do SQL Server (1205) viram 409 em vez de 500.
  const isConflict = (e: unknown): boolean =>
    (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') ||
    /deadlock|serializ|1205/i.test(e instanceof Error ? e.message : '');

  return {
    async listByTrack(trackId: string): Promise<{ items: Topic[] }> {
      if (!(await repo.trackExists(trackId))) throw notFound();
      return { items: (await repo.listByTrack(trackId)).map(toTopic) };
    },

    async create(input: CreateTopic): Promise<Topic> {
      if (!(await repo.trackExists(input.trackId))) throw notFound();
      const parentId = input.parentId ?? null;
      if (input.domainId) await assertDomain(repo, input.domainId, input.trackId);
      if (parentId) await assertParent(repo, parentId, input.trackId);
      return toTopic(
        await repo.create({
          trackId: input.trackId,
          domainId: input.domainId ?? null,
          parentId,
          name: input.name,
          position: await repo.countSiblings(input.trackId, parentId),
        }),
      );
    },

    // Checagem de ciclo + update na mesma transação Serializable: dois PATCH concorrentes (A→B e B→A)
    // travam um no outro (deadlock) em vez de ambos gravarem; o perdedor vira 409.
    async update(id: string, input: UpdateTopic): Promise<Topic> {
      try {
        return await prisma.$transaction(
          async (tx) => {
            const r = createTopicsRepository(tx);
            const topic = await r.findById(id);
            if (!topic) throw notFound();
            if (input.domainId) await assertDomain(r, input.domainId, topic.trackId);
            if (input.parentId) await assertParent(r, input.parentId, topic.trackId, id);
            return toTopic(await r.update(id, input));
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (e) {
        if (!(e instanceof AppError) && isConflict(e)) throw new AppError(409, 'topic_conflict');
        throw e;
      }
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.findById(id))) throw notFound();
      if ((await repo.countChildren(id)) > 0) throw new AppError(409, 'topic_has_children');
      await repo.remove(id);
    },
  };
}
