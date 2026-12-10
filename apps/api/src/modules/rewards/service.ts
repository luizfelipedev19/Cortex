import {
  ROOM_ITEMS,
  catStageFor,
  isItemUnlocked,
  levelFor,
  nextCatStage,
  roomLayoutSchema,
  stampFor,
  type Rewards,
  type RoomLayout,
} from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';
import { currentUserId } from '../../lib/tenant.js';
import { createEngagementService } from '../engagement/service.js';
import { getSettings } from '../settings/service.js';
import { settingsRepository } from '../settings/repository.js';

const ROOM_KEY = 'room';
const MAX_STAMP_TOPICS = 60;

export function createRewardsService(prisma: PrismaClient) {
  const engagement = createEngagementService(prisma);

  async function readRoom(): Promise<RoomLayout> {
    const rows = await settingsRepository.all(prisma);
    const raw = rows.find((r) => r.key === ROOM_KEY)?.value;
    if (!raw) return {};
    try {
      const parsed = roomLayoutSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }

  /** Respostas por tema (via questão): SQL manual com `user_id` em todas as tabelas. */
  async function topicAttempts() {
    const uid = currentUserId();
    const rows = await prisma.$queryRaw<{ id: string; name: string; attempts: number; correct: number }[]>`
      SELECT TOP (${MAX_STAMP_TOPICS}) t.id AS id, t.name AS name, COUNT(*) AS attempts,
             SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM question_attempts a
      JOIN questions q ON q.id = a.question_id AND q.user_id = ${uid}
      JOIN topics t ON t.id = q.topic_id AND t.user_id = ${uid}
      WHERE a.user_id = ${uid}
      GROUP BY t.id, t.name
      ORDER BY COUNT(*) DESC`;
    return rows.map((r) => ({ id: r.id, name: r.name, attempts: Number(r.attempts), correct: Number(r.correct) }));
  }

  async function get(): Promise<Rewards> {
    const { timezone } = await getSettings(prisma);
    const [xp, ach, room, topics] = await Promise.all([engagement.xp(timezone), engagement.list(), readRoom(), topicAttempts()]);
    const info = levelFor(xp);
    const have = new Set(ach.items.filter((i) => i.unlockedAt !== null).map((i) => i.code));
    const stage = catStageFor(info.level);
    const next = nextCatStage(info.level);
    return {
      level: info.level,
      title: info.title,
      xp,
      stage: { id: stage.id, name: stage.name },
      nextStage: next ? { name: next.name, level: next.from } : null,
      items: ROOM_ITEMS.map((d) => ({ id: d.id, name: d.name, slot: d.slot, rarity: d.rarity, hint: d.hint, unlocked: isItemUnlocked(d, info.level, have) })),
      room,
      stamps: topics.map((t) => {
        const s = stampFor(t.attempts, t.correct);
        return { topicId: t.id, name: t.name, attempts: t.attempts, correct: t.correct, accuracy: s.accuracy, tier: s.tier, next: s.next };
      }),
    };
  }

  return {
    get,

    /** Só aceita itens que a pessoa já liberou e que pertencem ao espaço escolhido. */
    async saveRoom(room: RoomLayout): Promise<Rewards> {
      const current = await get();
      const unlocked = new Set(current.items.filter((i) => i.unlocked).map((i) => i.id));
      const byId = new Map(ROOM_ITEMS.map((d) => [d.id, d]));
      const clean: RoomLayout = {};
      for (const [slot, id] of Object.entries(room) as [keyof RoomLayout, string | null | undefined][]) {
        if (id === null || id === undefined) continue;
        const def = byId.get(id);
        if (!def || def.slot !== slot || !unlocked.has(id)) throw new AppError(400, 'item_locked');
        clean[slot] = id;
      }
      await settingsRepository.upsert(prisma, ROOM_KEY, JSON.stringify(clean));
      return { ...current, room: clean };
    },
  };
}
