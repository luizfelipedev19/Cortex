import { describe, expect, it } from 'vitest';
import { ROOM_ITEMS, catStageFor, isItemUnlocked, nextCatStage, stampFor } from './rewards.js';
import { levelFor, titleForLevel } from './xp.js';

describe('selos do passaporte', () => {
  it('exige volume e aproveitamento ao mesmo tempo', () => {
    expect(stampFor(10, 10).tier).toBe('none');
    expect(stampFor(20, 14).tier).toBe('bronze');
    expect(stampFor(20, 13).tier).toBe('none');
    expect(stampFor(60, 48).tier).toBe('silver');
    expect(stampFor(150, 135).tier).toBe('gold');
    expect(stampFor(150, 120).tier).toBe('silver');
  });
  it('informa o próximo selo, e nenhum no ouro', () => {
    expect(stampFor(5, 5).next).toEqual({ tier: 'bronze', attempts: 20, accuracy: 70 });
    expect(stampFor(20, 15).next?.tier).toBe('silver');
    expect(stampFor(200, 200).next).toBeNull();
  });
});

describe('gato e sala', () => {
  it('evolui por faixa de nível', () => {
    expect([1, 4, 5, 9, 10, 19, 20, 34, 35, 80].map((l) => catStageFor(l).name)).toEqual(['Filhote', 'Filhote', 'Estudante', 'Estudante', 'Mago', 'Mago', 'Sábio', 'Sábio', 'Lendário', 'Lendário']);
    expect(nextCatStage(35)).toBeNull();
    expect(nextCatStage(1)?.from).toBe(5);
  });
  it('itens liberam por nível e por conquista', () => {
    const trophy = ROOM_ITEMS.find((i) => i.id === 'trophy')!;
    expect(isItemUnlocked(trophy, 99, new Set())).toBe(false);
    expect(isItemUnlocked(trophy, 1, new Set(['exam_passed']))).toBe(true);
    expect(isItemUnlocked(ROOM_ITEMS.find((i) => i.id === 'poster')!, 2, new Set())).toBe(true);
  });
  it('ids únicos e todo espaço tem item comum', () => {
    expect(new Set(ROOM_ITEMS.map((i) => i.id)).size).toBe(ROOM_ITEMS.length);
    for (const slot of ['wall', 'shelf', 'floor', 'desk', 'window']) expect(ROOM_ITEMS.some((i) => i.slot === slot && i.rarity === 'common')).toBe(true);
  });
  it('títulos continuam depois do nível 30', () => {
    expect(titleForLevel(30)).toBe('Lenda do Estudo');
    expect(titleForLevel(100)).toBe('Imortal');
    expect(levelFor(495_000).level).toBe(100);
  });
});
