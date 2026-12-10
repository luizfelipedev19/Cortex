export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type RoomSlot = 'wall' | 'shelf' | 'floor' | 'desk' | 'window';

export const RARITY_LABEL: Record<Rarity, string> = { common: 'Comum', rare: 'Rara', epic: 'Épica', legendary: 'Lendária' };
export const SLOT_LABEL: Record<RoomSlot, string> = { wall: 'Parede', shelf: 'Estante', floor: 'Chão', desk: 'Mesa', window: 'Janela' };
export const ROOM_SLOTS = Object.keys(SLOT_LABEL) as RoomSlot[];

/** Fases do Gato Gênio: o visual evolui com o nível. */
export const CAT_STAGES = [
  { id: 1, name: 'Filhote', from: 1 },
  { id: 2, name: 'Estudante', from: 5 },
  { id: 3, name: 'Mago', from: 10 },
  { id: 4, name: 'Sábio', from: 20 },
  { id: 5, name: 'Lendário', from: 35 },
] as const;

export type CatStage = (typeof CAT_STAGES)[number];

export const catStageFor = (level: number): CatStage => [...CAT_STAGES].reverse().find((s) => level >= s.from) ?? CAT_STAGES[0];
export const nextCatStage = (level: number): CatStage | null => CAT_STAGES.find((s) => s.from > level) ?? null;

export interface RoomItemDef {
  id: string;
  name: string;
  slot: RoomSlot;
  rarity: Rarity;
  /** Libera ao atingir este nível… */
  level?: number;
  /** …ou ao desbloquear esta conquista (o item pode exigir os dois). */
  achievement?: string;
  hint: string;
}

/** Itens para decorar a sala do gato. Um item por espaço é exibido; a pessoa escolhe qual. */
export const ROOM_ITEMS: readonly RoomItemDef[] = [
  { id: 'poster', name: 'Pôster de galáxia', slot: 'wall', rarity: 'common', level: 2, hint: 'Nível 2' },
  { id: 'diploma', name: 'Diploma emoldurado', slot: 'wall', rarity: 'rare', level: 10, hint: 'Nível 10' },
  { id: 'blackboard', name: 'Lousa de fórmulas', slot: 'wall', rarity: 'epic', level: 25, hint: 'Nível 25' },
  { id: 'books', name: 'Pilha de livros', slot: 'shelf', rarity: 'common', level: 3, hint: 'Nível 3' },
  { id: 'globe', name: 'Globo terrestre', slot: 'shelf', rarity: 'rare', level: 8, hint: 'Nível 8' },
  { id: 'trophy', name: 'Troféu dourado', slot: 'shelf', rarity: 'epic', achievement: 'exam_passed', hint: 'Conquista: Aprovado no simulado' },
  { id: 'crystal', name: 'Cristal do saber', slot: 'shelf', rarity: 'legendary', level: 60, hint: 'Nível 60' },
  { id: 'plant', name: 'Vasinho de planta', slot: 'floor', rarity: 'common', level: 4, hint: 'Nível 4' },
  { id: 'armchair', name: 'Poltrona de leitura', slot: 'floor', rarity: 'rare', level: 12, hint: 'Nível 12' },
  { id: 'telescope', name: 'Telescópio', slot: 'floor', rarity: 'epic', level: 30, hint: 'Nível 30' },
  { id: 'lamp', name: 'Luminária', slot: 'desk', rarity: 'common', level: 6, hint: 'Nível 6' },
  { id: 'laptop', name: 'Notebook', slot: 'desk', rarity: 'rare', level: 15, hint: 'Nível 15' },
  { id: 'hourglass', name: 'Ampulheta dourada', slot: 'desk', rarity: 'epic', achievement: 'streak_30', hint: 'Conquista: Mês de foco' },
  { id: 'moon', name: 'Lua crescente', slot: 'window', rarity: 'common', level: 5, hint: 'Nível 5' },
  { id: 'stars', name: 'Céu estrelado', slot: 'window', rarity: 'rare', level: 18, hint: 'Nível 18' },
  { id: 'aurora', name: 'Aurora boreal', slot: 'window', rarity: 'epic', level: 40, hint: 'Nível 40' },
  { id: 'portal', name: 'Portal cósmico', slot: 'window', rarity: 'legendary', level: 100, hint: 'Nível 100' },
];

export function isItemUnlocked(def: RoomItemDef, level: number, achievements: ReadonlySet<string>): boolean {
  return (def.level === undefined || level >= def.level) && (def.achievement === undefined || achievements.has(def.achievement));
}

export type StampTier = 'none' | 'bronze' | 'silver' | 'gold';

/** Selo do passaporte: precisa de volume (questões respondidas) E de aproveitamento. */
export const STAMP_RULES = [
  { tier: 'bronze', attempts: 20, accuracy: 70 },
  { tier: 'silver', attempts: 60, accuracy: 80 },
  { tier: 'gold', attempts: 150, accuracy: 90 },
] as const;

export interface StampResult {
  tier: StampTier;
  accuracy: number;
  /** Próximo selo e o que falta para ele; null no ouro. */
  next: { tier: 'bronze' | 'silver' | 'gold'; attempts: number; accuracy: number } | null;
}

export function stampFor(attempts: number, correct: number): StampResult {
  const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
  let reached = -1;
  STAMP_RULES.forEach((r, i) => {
    if (attempts >= r.attempts && accuracy >= r.accuracy) reached = i;
  });
  const next = STAMP_RULES[reached + 1];
  return {
    tier: reached < 0 ? 'none' : STAMP_RULES[reached]!.tier,
    accuracy,
    next: next ? { tier: next.tier, attempts: next.attempts, accuracy: next.accuracy } : null,
  };
}
