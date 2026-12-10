import { describe, expect, it } from 'vitest';
import type { FriendEntry } from '@cortex/shared';
import { describeEntry, rankEntries } from './ranking';

const e = (name: string, xp: number | null, streak = 0, weekMin = 0, isMe = false): FriendEntry => ({
  friendshipId: null,
  displayName: name,
  isMe,
  stats: xp === null ? null : { xp, streak, weekStudyMs: weekMin * 60_000, weekActiveDays: weekMin ? 3 : 0 },
});

describe('rankEntries', () => {
  it('ordena por XP, empates dividem a posição e ocultos vão ao fim', () => {
    const r = rankEntries([e('Ana', 100), e('Bia', 300), e('Caio', 100), e('Dani', null), e('Eva', 50)], 'xp');
    expect(r.map((x) => [x.displayName, x.position])).toEqual([['Bia', 1], ['Ana', 2], ['Caio', 2], ['Eva', 4], ['Dani', null]]);
  });

  it('muda o critério', () => {
    const r = rankEntries([e('Ana', 100, 2, 10), e('Bia', 300, 1, 5)], 'streak');
    expect(r[0]!.displayName).toBe('Ana');
    expect(rankEntries([e('Ana', 100, 2, 10), e('Bia', 300, 1, 50)], 'week')[0]!.displayName).toBe('Bia');
  });
});

describe('describeEntry', () => {
  it('descreve cada critério e o caso oculto', () => {
    expect(describeEntry(e('A', 0), 'xp')).toMatch(/^Nível 1/);
    expect(describeEntry(e('A', 0, 1), 'streak')).toBe('1 dia seguidos');
    expect(describeEntry(e('A', 0, 0, 95), 'week')).toBe('1 h 35 min em 3 dias');
    expect(describeEntry(e('A', null), 'xp')).toBe('Números ocultos');
  });
});
