import type { PrismaClient } from '../../generated/prisma/client.js';

export interface UserRecord {
  id: string;
  username: string;
  passwordHash: string;
  sessionVersion: number;
}

export type SessionRecord = Omit<UserRecord, 'passwordHash'>;

// O hash só é lido no login; o lookup por request não o traz.
const select = { id: true, username: true, passwordHash: true, sessionVersion: true } as const;
const sessionSelect = { id: true, username: true, sessionVersion: true } as const;

export function createAuthRepository(prisma: PrismaClient) {
  return {
    findSessionById: (id: string): Promise<SessionRecord | null> =>
      prisma.user.findUnique({ where: { id }, select: sessionSelect }),
    findByUsername: (username: string): Promise<UserRecord | null> =>
      prisma.user.findUnique({ where: { username }, select }),
    async bumpSessionVersion(id: string): Promise<void> {
      await prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } });
    },
  };
}
