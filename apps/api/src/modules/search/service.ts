import { normalizeSearch, type SearchQuery, type SearchResponse } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { resolveTopicIdSets } from '../../lib/topic-scope.js';
import { escapeLike, normalizeTagName } from '../tags/repository.js';
import { createSearchRepository } from './repository.js';

export function createSearchService(prisma: PrismaClient) {
  const repo = createSearchRepository(prisma);

  return {
    async search(q: SearchQuery): Promise<SearchResponse> {
      const normalized = normalizeSearch(q.q);
      // Termo que normaliza para vazio (ex.: só diacríticos) viraria `%%` e, na collation CI_AI
      // (que ignora marcas combinantes), casaria tudo em notas/cards/questões.
      if (normalized.length === 0) {
        return { items: [], page: q.page, pageSize: q.pageSize, hasMore: false };
      }
      // Uma linha a mais só para saber se há próxima página.
      const rows = await repo.search({
        q: q.q,
        pattern: `%${escapeLike(q.q)}%`,
        questionPattern: `%${escapeLike(normalized)}%`,
        kinds: {
          note: q.type === 'all' || q.type === 'note',
          card: q.type === 'all' || q.type === 'card',
          question: q.type === 'all' || q.type === 'question',
        },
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
