import type { PrismaClient } from '../../generated/prisma/client.js';
import { notFound } from '../../lib/errors.js';
import { createTagsRepository } from './repository.js';

export function createTagsService(prisma: PrismaClient) {
  const repo = createTagsRepository(prisma);
  return {
    async list(q?: string) {
      return { items: await repo.search(q) };
    },
    async remove(id: string): Promise<void> {
      if (!(await repo.remove(id))) throw notFound();
    },
  };
}
