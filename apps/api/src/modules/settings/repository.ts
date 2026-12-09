import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const settingsRepository = {
  all: (db: Db) => db.setting.findMany(),
  async upsert(db: Db, key: string, value: string): Promise<void> {
    const userId = currentUserId();
    await db.setting.upsert({
      where: { userId_key: { userId, key } },
      create: { userId, key, value },
      update: { value },
    });
  },
};
