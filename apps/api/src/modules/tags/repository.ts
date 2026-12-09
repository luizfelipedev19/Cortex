import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

type Db = PrismaClient | Prisma.TransactionClient;

// Escapa os curingas do LIKE do SQL Server (% _ [) e a própria barra.
export const escapeLike = (s: string): string => s.replace(/[\\%_[]/g, (c) => `\\${c}`);

export const normalizeTagName = (name: string): string => name.trim().toLowerCase();

export async function upsertTagIds(tx: Db, names: string[]): Promise<string[]> {
  const unique = [...new Set(names.map(normalizeTagName).filter((n) => n.length > 0))];
  if (unique.length === 0) return [];

  const existing = await tx.tag.findMany({ where: { name: { in: unique } } });
  const byName = new Map(existing.map((t) => [t.name, t.id]));

  for (const name of unique) {
    if (byName.has(name)) continue;
    try {
      const created = await tx.tag.create({ data: { userId: currentUserId(), name } });
      byName.set(name, created.id);
    } catch (e) {
      // Corrida na unique(user_id, name): outra requisição criou antes; relê.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      const found = await tx.tag.findFirst({ where: { name } });
      if (!found) throw e;
      byName.set(name, found.id);
    }
  }
  return unique.map((n) => byName.get(n)!);
}

export function createTagsRepository(prisma: PrismaClient) {
  return {
    search(q: string | undefined): Promise<{ id: string; name: string }[]> {
      if (!q) {
        return prisma.tag.findMany({
          orderBy: { name: 'asc' },
          take: 20,
          select: { id: true, name: true },
        });
      }
      // Prisma não escapa % e _ em contains; aqui são literais (ESCAPE).
      const pattern = `%${escapeLike(normalizeTagName(q))}%`;
      // $queryRaw devolve uniqueidentifier em maiúsculas; normaliza como a busca faz.
      return prisma.$queryRaw<{ id: string; name: string }[]>`
        SELECT TOP 20 id, name FROM tags
        WHERE user_id = ${currentUserId()} AND name LIKE ${pattern} ESCAPE '\\'
        ORDER BY name ASC`.then((rows) => rows.map((r) => ({ ...r, id: r.id.toLowerCase() })));
    },
    async remove(id: string): Promise<boolean> {
      const { count } = await prisma.tag.deleteMany({ where: { id } });
      return count > 0;
    },
  };
}
