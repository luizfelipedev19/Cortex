import {
  DEFAULT_SETTINGS,
  isValidTimezone,
  settingsSchema,
  type Settings,
  type UpdateSettings,
} from '@cortex/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';
import { settingsRepository as repo } from './repository.js';

type Db = PrismaClient | Prisma.TransactionClient;

const keys = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

// Cada chave é guardada como JSON; valor ausente ou inválido cai no default.
export async function getSettings(db: Db): Promise<Settings> {
  const rows = new Map((await repo.all(db)).map((r) => [r.key, r.value]));
  const result: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of keys) {
    const raw = rows.get(key);
    if (raw === undefined) continue;
    try {
      const parsed = settingsSchema.shape[key].safeParse(JSON.parse(raw));
      if (parsed.success) result[key] = parsed.data;
    } catch {
      // JSON corrompido: mantém o default.
    }
  }
  return result as Settings;
}

export function createSettingsService(prisma: PrismaClient) {
  return {
    get: () => getSettings(prisma),
    async update(patch: UpdateSettings): Promise<Settings> {
      if (patch.timezone !== undefined && !isValidTimezone(patch.timezone)) {
        throw new AppError(400, 'invalid_timezone');
      }
      await prisma.$transaction(async (tx) => {
        for (const key of keys) {
          const value = patch[key];
          if (value !== undefined) await repo.upsert(tx, key, JSON.stringify(value));
        }
      });
      return getSettings(prisma);
    },
  };
}
