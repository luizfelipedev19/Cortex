import type { PrismaClient } from '../../generated/prisma/client.js';

export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  headline: string | null;
  avatarVersion: number;
  bannerVersion: number;
  passwordHash: string;
  sessionVersion: number;
}

export type SessionRecord = Omit<UserRecord, 'passwordHash'>;

// O hash só é lido no login e nas confirmações de senha; o lookup por request não o traz.
const profile = { displayName: true, headline: true, avatarVersion: true, bannerVersion: true } as const;
const select = { id: true, email: true, ...profile, passwordHash: true, sessionVersion: true } as const;
const sessionSelect = { id: true, email: true, ...profile, sessionVersion: true } as const;

/** Usa o cliente SEM escopo: a tabela de usuários e a exclusão de conta atravessam donos por natureza. */
export function createAuthRepository(prisma: PrismaClient) {
  return {
    findSessionById: (id: string): Promise<SessionRecord | null> =>
      prisma.user.findUnique({ where: { id }, select: sessionSelect }),
    findByEmail: (email: string): Promise<UserRecord | null> =>
      prisma.user.findUnique({ where: { email }, select }),
    findById: (id: string): Promise<UserRecord | null> => prisma.user.findUnique({ where: { id }, select }),
    create: (data: { email: string; displayName: string; passwordHash: string }) =>
      prisma.user.create({ data, select: sessionSelect }),
    async update(
      id: string,
      data: { email?: string; displayName?: string; headline?: string | null },
    ): Promise<SessionRecord> {
      return prisma.user.update({ where: { id }, data, select: sessionSelect });
    },
    async setPassword(id: string, passwordHash: string): Promise<void> {
      // Trocar a senha encerra as sessões abertas em todos os dispositivos.
      await prisma.user.update({
        where: { id },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
    },
    async bumpSessionVersion(id: string): Promise<void> {
      await prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } });
    },

    /**
     * Apaga a conta e tudo o que ela possui, numa transação. A ordem respeita as chaves
     * estrangeiras (filhos antes dos pais); as auto-relações de temas e pastas são soltas antes.
     */
    deleteAccount: (id: string) =>
      prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`DELETE FROM exam_questions WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM exams WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM question_attempts WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM question_options WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM question_tags WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM card_reviews WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM review_items WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM card_tags WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM cards WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM questions WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM note_topics WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM note_tags WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM plan_items WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM study_sessions WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM notes WHERE user_id = ${id}`;
          await tx.$executeRaw`UPDATE folders SET parent_id = NULL WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM folders WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM tags WHERE user_id = ${id}`;
          await tx.$executeRaw`UPDATE topics SET parent_id = NULL WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM topics WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM domains WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM tracks WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM user_images WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM settings WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM achievements WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM users WHERE id = ${id}`;
        },
        { timeout: 60_000 },
      ),
  };
}
