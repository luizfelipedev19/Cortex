import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const normalizeTagName = (name: string): string => name.trim().toLowerCase();

export async function upsertTagIds(tx: Db, names: string[]): Promise<string[]> {
  const unique = [...new Set(names.map(normalizeTagName).filter((n) => n.length > 0))];
  if (unique.length === 0) return [];

  const existing = await tx.tag.findMany({ where: { name: { in: unique } } });
  const byName = new Map(existing.map((t) => [t.name, t.id]));

  for (const name of unique) {
    if (byName.has(name)) continue;
    try {
      const created = await tx.tag.create({ data: { name } });
      byName.set(name, created.id);
    } catch (e) {
      // Corrida na unique(name): outra requisição criou antes; relê.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      const found = await tx.tag.findUnique({ where: { name } });
      if (!found) throw e;
      byName.set(name, found.id);
    }
  }
  return unique.map((n) => byName.get(n)!);
}

export function createTagsRepository(prisma: PrismaClient) {
  return {
    search: (q: string | undefined) =>
      prisma.tag.findMany({
        where: q ? { name: { contains: normalizeTagName(q) } } : undefined,
        orderBy: { name: 'asc' },
        take: 20,
        select: { id: true, name: true },
      }),
    async remove(id: string): Promise<boolean> {
      const { count } = await prisma.tag.deleteMany({ where: { id } });
      return count > 0;
    },
  };
}
