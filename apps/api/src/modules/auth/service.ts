import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Config } from '../../config.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { createAuthRepository } from './repository.js';

export const SESSION_COOKIE = 'cortex_session';

export interface SessionUser {
  id: string;
  username: string;
}

const uuid = z.uuid();

function parseSession(value: string): { userId: string; version: number; exp: number } | null {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userId, v, e] = parts as [string, string, string];
  const version = Number(v);
  const exp = Number(e);
  if (!uuid.safeParse(userId).success || !Number.isInteger(version) || !Number.isInteger(exp)) {
    return null;
  }
  return { userId, version, exp };
}

export function createAuthService(prisma: PrismaClient, config: Config) {
  const repo = createAuthRepository(prisma);
  // Hash pré-computado: usuário inexistente paga o mesmo custo de verify que senha errada.
  const dummyHash = hashPassword('cortex-dummy-password');

  return {
    async login(
      username: string,
      password: string,
    ): Promise<{ user: SessionUser; cookieValue: string } | null> {
      const user = await repo.findByUsername(username);
      const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash), password);
      if (!user || !ok) return null;
      const exp = Math.floor(Date.now() / 1000) + config.SESSION_TTL_HOURS * 3600;
      return {
        user: { id: user.id, username: user.username },
        cookieValue: `${user.id}.${user.sessionVersion}.${exp}`,
      };
    },

    async resolveSession(value: string): Promise<SessionUser | null> {
      const s = parseSession(value);
      if (!s || s.exp <= Math.floor(Date.now() / 1000)) return null;
      const user = await repo.findSessionById(s.userId);
      if (!user || user.sessionVersion !== s.version) return null;
      return { id: user.id, username: user.username };
    },

    async logout(user: SessionUser): Promise<void> {
      await repo.bumpSessionVersion(user.id);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
