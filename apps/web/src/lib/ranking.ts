import { levelFor } from '@cortex/shared';
import type { FriendEntry } from '@cortex/shared';

export type RankKey = 'xp' | 'streak' | 'week';
export const RANK_LABEL: Record<RankKey, string> = { xp: 'Nível e XP', streak: 'Sequência', week: 'Estudo da semana' };

const value = (e: FriendEntry, key: RankKey): number | null => {
  if (!e.stats) return null;
  return key === 'xp' ? e.stats.xp : key === 'streak' ? e.stats.streak : e.stats.weekStudyMs;
};

/** Ordena do maior para o menor; quem ocultou os números vai para o fim e todos mantêm a ordem do empate. */
export function rankEntries(entries: FriendEntry[], key: RankKey): (FriendEntry & { position: number | null })[] {
  const sorted = [...entries].sort((a, b) => {
    const va = value(a, key);
    const vb = value(b, key);
    if (va === null && vb === null) return a.displayName.localeCompare(b.displayName, 'pt-BR');
    if (va === null) return 1;
    if (vb === null) return -1;
    return vb - va || a.displayName.localeCompare(b.displayName, 'pt-BR');
  });
  let pos = 0;
  let prev: number | null | undefined;
  return sorted.map((e, i) => {
    const v = value(e, key);
    if (v === null) return { ...e, position: null };
    // Empate divide a mesma posição (1, 1, 3).
    if (v !== prev) pos = i + 1;
    prev = v;
    return { ...e, position: pos };
  });
}

export function describeEntry(e: FriendEntry, key: RankKey): string {
  if (!e.stats) return 'Números ocultos';
  if (key === 'xp') {
    const l = levelFor(e.stats.xp);
    return `Nível ${l.level} · ${l.title} · ${e.stats.xp} XP`;
  }
  if (key === 'streak') return `${e.stats.streak} ${e.stats.streak === 1 ? 'dia' : 'dias'} seguidos`;
  const min = Math.floor(e.stats.weekStudyMs / 60_000);
  return `${min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`} em ${e.stats.weekActiveDays} ${e.stats.weekActiveDays === 1 ? 'dia' : 'dias'}`;
}
