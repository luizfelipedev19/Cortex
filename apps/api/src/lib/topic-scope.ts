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
        const list = children.get(e.parentId);
        if (list) list.push(e.id);
        else children.set(e.parentId, [e.id]);
      }
      // Set de visitados: termina mesmo se houver ciclo pré-existente nos dados.
      const seen = new Set([filters.topicId]);
      const result = [filters.topicId];
      for (let i = 0; i < result.length; i++) {
        for (const c of children.get(result[i]!) ?? []) {
          if (!seen.has(c)) {
            seen.add(c);
            result.push(c);
          }
        }
      }
      sets.push(result);
    }
  }
  return sets;
}
