import type { SearchQuery, SearchResponse } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { resolveTopicIdSets } from '../../lib/topic-scope.js';
import { escapeLike, normalizeTagName } from '../tags/repository.js';
import { createSearchRepository } from './repository.js';

export function createSearchService(prisma: PrismaClient) {
  const repo = createSearchRepository(prisma);

  return {
    async search(q: SearchQuery): Promise<SearchResponse> {
      // Uma linha a mais só para saber se há próxima página.
      const rows = await repo.search({
        q: q.q,
        pattern: `%${escapeLike(q.q)}%`,
        kinds: { note: q.type !== 'card', card: q.type !== 'note' },
        topicIdSets: await resolveTopicIdSets(prisma, q),
        tag: q.tag ? normalizeTagName(q.tag) : undefined,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize + 1,
      });
      return {
        items: rows.slice(0, q.pageSize).map((r) => ({
          kind: r.kind,
          id: r.id.toLowerCase(),
          title: r.title,
          snippet: r.snippet,
          updatedAt: r.updated_at.toISOString(),
        })),
        page: q.page,
        pageSize: q.pageSize,
        hasMore: rows.length > q.pageSize,
      };
    },
  };
}
