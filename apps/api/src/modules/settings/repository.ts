import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export const settingsRepository = {
  all: (db: Db) => db.setting.findMany(),
  async upsert(db: Db, key: string, value: string): Promise<void> {
    await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  },
};
