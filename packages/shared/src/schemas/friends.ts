import { z } from 'zod';

/** O que um amigo enxerga de você: só números gerais. Nada de notas, cards, questões ou e-mail. */
export const friendStatsSchema = z.object({
  xp: z.number().int(),
  streak: z.number().int(),
  weekStudyMs: z.number().int(),
  weekActiveDays: z.number().int(),
});

export const friendEntrySchema = z.object({
  /** Id da amizade (para remover); nulo na linha da própria pessoa. */
  friendshipId: z.uuid().nullable(),
  displayName: z.string(),
  isMe: z.boolean(),
  /** Nulo quando a pessoa escolheu ocultar os números dos amigos. */
  stats: friendStatsSchema.nullable(),
});

export const friendRequestSchema = z.object({ id: z.uuid(), displayName: z.string() });

export const friendsOverviewSchema = z.object({
  /** Código para os outros te adicionarem (ex.: "K7QM-4D2X"). */
  code: z.string(),
  /** Os amigos veem seus números? */
  visible: z.boolean(),
  friends: z.array(friendEntrySchema),
  incoming: z.array(friendRequestSchema),
  outgoing: z.array(friendRequestSchema),
});

export const sendFriendRequestSchema = z.object({ code: z.string().trim().min(4).max(20) });
export const friendVisibilitySchema = z.object({ visible: z.boolean() });

export const MAX_FRIENDS = 30;
export const MAX_PENDING_OUT = 20;

export type FriendEntry = z.infer<typeof friendEntrySchema>;
export type FriendsOverview = z.infer<typeof friendsOverviewSchema>;
export type FriendStats = z.infer<typeof friendStatsSchema>;
