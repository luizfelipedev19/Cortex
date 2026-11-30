import type { PrismaClient } from '../../generated/prisma/client.js';

export interface UserRecord {
  id: string;
  username: string;
  passwordHash: string;
  sessionVersion: number;
}

const select = { id: true, username: true, passwordHash: true, sessionVersion: true } as const;

export function createAuthRepository(prisma: PrismaClient) {
  return {
    findById: (id: string): Promise<UserRecord | null> =>
      prisma.user.findUnique({ where: { id }, select }),
    findByUsername: (username: string): Promise<UserRecord | null> =>
      prisma.user.findUnique({ where: { username }, select }),
    async bumpSessionVersion(id: string): Promise<void> {
      await prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } });
    },
  };
}
