import { randomInt } from 'node:crypto';
import { MAX_FRIENDS, MAX_PENDING_OUT, localDayKey } from '@cortex/shared';
import type { FriendEntry, FriendStats, FriendsOverview } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';
import { runAsUser } from '../../lib/tenant.js';
import { createEngagementService } from '../engagement/service.js';
import { getSettings } from '../settings/service.js';

/** Sem 0, O, 1, I e L: o código é digitado à mão e não pode confundir. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 8;

const newCode = () => Array.from({ length: CODE_LEN }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const pretty = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
/** Aceita "k7qm 4d2x", "K7QM-4D2X" etc. */
const normalize = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/**
 * Amizades e ranking. `root` é o cliente SEM escopo (amizades e usuários atravessam donos); `scoped` calcula os
 * números de cada pessoa sempre dentro do contexto dela (`runAsUser`). Toda consulta aqui filtra pela conta
 * autenticada, e um amigo só vê números gerais (XP, sequência, estudo da semana), nunca conteúdo.
 */
export function createFriendsService(root: PrismaClient, scoped: PrismaClient) {
  const engagement = createEngagementService(scoped);

  async function ensureCode(userId: string): Promise<string> {
    const u = await root.user.findUniqueOrThrow({ where: { id: userId }, select: { friendCode: true } });
    if (u.friendCode) return u.friendCode;
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      try {
        await root.user.update({ where: { id: userId }, data: { friendCode: code } });
        return code;
      } catch (e) {
        if (!isUnique(e)) throw e;
      }
    }
    throw new AppError(500, 'friend_code_failed');
  }

  /** Números de uma pessoa, calculados no contexto dela. Só leitura. */
  async function statsOf(userId: string): Promise<FriendStats> {
    return runAsUser(userId, async () => {
      const { timezone } = await getSettings(scoped);
      const today = localDayKey(new Date(), timezone);
      const { xp, streak, week } = await engagement.summary(today, timezone);
      return { xp, streak, weekStudyMs: week.current.studyMs, weekActiveDays: week.current.activeDays };
    });
  }

  async function countFriends(userId: string): Promise<number> {
    return root.friendship.count({ where: { status: 'accepted', OR: [{ requesterId: userId }, { addresseeId: userId }] } });
  }

  return {
    async overview(userId: string): Promise<FriendsOverview> {
      const code = await ensureCode(userId);
      const me = await root.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true, friendStatsVisible: true } });
      const rows = await root.friendship.findMany({
        where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
        include: {
          requester: { select: { id: true, displayName: true, friendStatsVisible: true } },
          addressee: { select: { id: true, displayName: true, friendStatsVisible: true } },
        },
        orderBy: { createdAt: 'asc' },
      });

      const accepted = rows.filter((r) => r.status === 'accepted');
      // Tudo em paralelo: a própria pessoa e cada amigo (cada um calculado no contexto da sua conta).
      const [mine, ...others] = await Promise.all([
        statsOf(userId),
        ...accepted.map(async (r) => {
          const other = r.requesterId === userId ? r.addressee : r.requester;
          return {
            friendshipId: r.id,
            displayName: other.displayName,
            isMe: false,
            stats: other.friendStatsVisible ? await statsOf(other.id) : null,
          } satisfies FriendEntry;
        }),
      ]);
      const friends: FriendEntry[] = [{ friendshipId: null, displayName: me.displayName, isMe: true, stats: mine as FriendStats }, ...(others as FriendEntry[])];

      return {
        code: pretty(code),
        visible: me.friendStatsVisible,
        friends,
        incoming: rows.filter((r) => r.status === 'pending' && r.addresseeId === userId).map((r) => ({ id: r.id, displayName: r.requester.displayName })),
        outgoing: rows.filter((r) => r.status === 'pending' && r.requesterId === userId).map((r) => ({ id: r.id, displayName: r.addressee.displayName })),
      };
    },

    async sendRequest(userId: string, rawCode: string): Promise<void> {
      const code = normalize(rawCode);
      // Mesmo erro para código inexistente e malformado: não ajuda a procurar contas.
      if (code.length !== CODE_LEN) throw new AppError(404, 'friend_code_invalid');
      const target = await root.user.findFirst({ where: { friendCode: code }, select: { id: true } });
      if (!target) throw new AppError(404, 'friend_code_invalid');
      if (target.id === userId) throw new AppError(400, 'friend_self');

      const existing = await root.friendship.findFirst({
        where: { OR: [{ requesterId: userId, addresseeId: target.id }, { requesterId: target.id, addresseeId: userId }] },
      });
      if (existing) {
        if (existing.status === 'accepted') throw new AppError(409, 'already_friends');
        // A outra pessoa já tinha pedido: pedir de volta equivale a aceitar.
        if (existing.requesterId === target.id) {
          await this.accept(userId, existing.id);
          return;
        }
        throw new AppError(409, 'request_exists');
      }
      if ((await countFriends(userId)) >= MAX_FRIENDS) throw new AppError(409, 'friend_limit');
      const pending = await root.friendship.count({ where: { requesterId: userId, status: 'pending' } });
      if (pending >= MAX_PENDING_OUT) throw new AppError(409, 'too_many_requests');
      try {
        await root.friendship.create({ data: { requesterId: userId, addresseeId: target.id, status: 'pending' } });
      } catch (e) {
        if (isUnique(e)) throw new AppError(409, 'request_exists');
        throw e;
      }
    },

    async accept(userId: string, friendshipId: string): Promise<void> {
      const f = await root.friendship.findFirst({ where: { id: friendshipId, addresseeId: userId, status: 'pending' } });
      if (!f) throw new AppError(404, 'not_found');
      if ((await countFriends(userId)) >= MAX_FRIENDS) throw new AppError(409, 'friend_limit');
      // updateMany com status pendente: dois cliques não aceitam duas vezes.
      await root.friendship.updateMany({ where: { id: f.id, status: 'pending' }, data: { status: 'accepted', acceptedAt: new Date() } });
    },

    /** Recusa, cancela um pedido ou desfaz a amizade: nos três casos a linha some. */
    async remove(userId: string, friendshipId: string): Promise<void> {
      const { count } = await root.friendship.deleteMany({
        where: { id: friendshipId, OR: [{ requesterId: userId }, { addresseeId: userId }] },
      });
      if (count === 0) throw new AppError(404, 'not_found');
    },

    async regenerateCode(userId: string): Promise<string> {
      await root.user.update({ where: { id: userId }, data: { friendCode: null } });
      return pretty(await ensureCode(userId));
    },

    async setVisibility(userId: string, visible: boolean): Promise<void> {
      await root.user.update({ where: { id: userId }, data: { friendStatsVisible: visible } });
    },
  };
}
