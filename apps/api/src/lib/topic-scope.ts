import type { PrismaClient } from '../generated/prisma/client.js';

// Resolve trackId/topicId (subárvore) em conjuntos de topic ids; cada conjunto vira um filtro (AND).
// Conjunto vazio = nada casa.
export async function resolveTopicIdSets(
  prisma: PrismaClient,
  filters: { trackId?: string; topicId?: string },
): Promise<string[][]> {
  const sets: string[][] = [];
  if (filters.trackId) {
    const rows = await prisma.topic.findMany({
      where: { trackId: filters.trackId },
      select: { id: true },
    });
    sets.push(rows.map((r) => r.id));
  }
  if (filters.topicId) {
    const root = await prisma.topic.findUnique({
      where: { id: filters.topicId },
      select: { trackId: true },
    });
    if (!root) {
      sets.push([]);
    } else {
      const children = new Map<string, string[]>();
      const edges = await prisma.topic.findMany({
        where: { trackId: root.trackId },
        select: { id: true, parentId: true },
      });
      for (const e of edges) {
        if (!e.parentId) continue;
        children.set(e.parentId, [...(children.get(e.parentId) ?? []), e.id]);
      }
      const result = [filters.topicId];
      for (let i = 0; i < result.length; i++) result.push(...(children.get(result[i]!) ?? []));
      sets.push(result);
    }
  }
  return sets;
}
