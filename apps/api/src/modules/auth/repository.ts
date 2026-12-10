import type { PrismaClient } from '../../generated/prisma/client.js';

export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  headline: string | null;
  avatarVersion: number;
  bannerVersion: number;
  emailVerifiedAt: Date | null;
  termsVersion: string | null;
  passwordHash: string;
  sessionVersion: number;
}

export type SessionRecord = Omit<UserRecord, 'passwordHash'>;

// O hash só é lido no login e nas confirmações de senha; o lookup por request não o traz.
const profile = { displayName: true, headline: true, avatarVersion: true, bannerVersion: true, emailVerifiedAt: true, termsVersion: true } as const;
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
    create: (data: { email: string; displayName: string; passwordHash: string; termsAcceptedAt: Date; termsVersion: string }) =>
      prisma.user.create({ data, select: sessionSelect }),
    async acceptTerms(id: string, version: string): Promise<void> {
      await prisma.user.update({ where: { id }, data: { termsAcceptedAt: new Date(), termsVersion: version } });
    },
    async update(
      id: string,
      data: { email?: string; displayName?: string; headline?: string | null; emailVerifiedAt?: Date | null },
    ): Promise<SessionRecord> {
      return prisma.user.update({ where: { id }, data, select: sessionSelect });
    },
    async setPassword(id: string, passwordHash: string): Promise<void> {
      // Trocar a senha encerra as sessões abertas em todos os dispositivos e invalida links de redefinição pendentes.
      await prisma.$transaction([
        prisma.user.update({ where: { id }, data: { passwordHash, sessionVersion: { increment: 1 } } }),
        prisma.emailToken.deleteMany({ where: { userId: id, kind: 'reset' } }),
      ]);
    },
    /** Um link por tipo: o anterior deixa de valer assim que um novo é emitido. */
    async replaceToken(data: { userId: string; kind: string; email: string; tokenHash: string; expiresAt: Date }): Promise<void> {
      await prisma.$transaction([
        prisma.emailToken.deleteMany({ where: { userId: data.userId, kind: data.kind } }),
        prisma.emailToken.create({ data }),
      ]);
    },
    findToken: (tokenHash: string, kind: string) =>
      prisma.emailToken.findFirst({ where: { tokenHash, kind, usedAt: null, expiresAt: { gt: new Date() } } }),
    latestTokenAt: async (userId: string, kind: string): Promise<Date | null> =>
      (await prisma.emailToken.findFirst({ where: { userId, kind }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }))
        ?.createdAt ?? null,
    async consumeToken(id: string): Promise<boolean> {
      // updateMany com usedAt nulo: dois cliques simultâneos no mesmo link não passam os dois.
      const { count } = await prisma.emailToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
      return count === 1;
    },
    async markVerified(id: string): Promise<void> {
      await prisma.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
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
          await tx.$executeRaw`DELETE FROM question_collections WHERE user_id = ${id}`;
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
          await tx.$executeRaw`DELETE FROM friendships WHERE requester_id = ${id} OR addressee_id = ${id}`;
          await tx.$executeRaw`DELETE FROM ai_settings WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM email_tokens WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM user_images WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM note_images WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM settings WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM achievements WHERE user_id = ${id}`;
          await tx.$executeRaw`DELETE FROM users WHERE id = ${id}`;
        },
        { timeout: 60_000 },
      ),
  };
}
