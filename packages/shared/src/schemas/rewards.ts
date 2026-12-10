import { z } from 'zod';

export const raritySchema = z.enum(['common', 'rare', 'epic', 'legendary']);
export const roomSlotSchema = z.enum(['wall', 'shelf', 'floor', 'desk', 'window']);
export const stampTierSchema = z.enum(['none', 'bronze', 'silver', 'gold']);

export const rewardItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  slot: roomSlotSchema,
  rarity: raritySchema,
  hint: z.string(),
  unlocked: z.boolean(),
});

export const stampSchema = z.object({
  topicId: z.uuid(),
  name: z.string(),
  attempts: z.number().int(),
  correct: z.number().int(),
  accuracy: z.number().int(),
  tier: stampTierSchema,
  next: z.object({ tier: z.enum(['bronze', 'silver', 'gold']), attempts: z.number().int(), accuracy: z.number().int() }).nullable(),
});

export const roomLayoutSchema = z.partialRecord(roomSlotSchema, z.string().max(32).nullable());

export const rewardsSchema = z.object({
  level: z.number().int(),
  title: z.string(),
  xp: z.number().int(),
  stage: z.object({ id: z.number().int(), name: z.string() }),
  nextStage: z.object({ name: z.string(), level: z.number().int() }).nullable(),
  items: z.array(rewardItemSchema),
  room: roomLayoutSchema,
  stamps: z.array(stampSchema),
});

export const saveRoomSchema = z.object({ room: roomLayoutSchema });

export type Rewards = z.infer<typeof rewardsSchema>;
export type RoomLayout = z.infer<typeof roomLayoutSchema>;
export type Stamp = z.infer<typeof stampSchema>;
export type RewardItem = z.infer<typeof rewardItemSchema>;
