import { describe, expect, it } from 'vitest';
import { pickWeighted, shuffle } from './exam-select.js';

// ADR 0004 §Regras de domínio "Sorteio (RF-05.3)" e "Ordem".
// Peso w = 1 + 4·score; score = 1 se nunca respondida, senão wrong/attempts.

/** mulberry32: rng semeado com saída em [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEVER = (id: string) => ({ id, attempts: 0, wrong: 0 }); // w = 5
const ALWAYS_RIGHT = (id: string) => ({ id, attempts: 4, wrong: 0 }); // w = 1
const ALWAYS_WRONG = (id: string) => ({ id, attempts: 3, wrong: 3 }); // w = 5
const HALF_WRONG = (id: string) => ({ id, attempts: 4, wrong: 2 }); // w = 3

const RUNS = 5000;

function frequency(
  cands: { id: string; attempts: number; wrong: number }[],
  target: string,
  seed: number,
): number {
  const rng = mulberry32(seed);
  let hits = 0;
  for (let i = 0; i < RUNS; i++) {
    const r = pickWeighted(cands, 1, rng);
    expect(r).toHaveLength(1);
    if (r[0] === target) hits++;
  }
  return hits / RUNS;
}

describe('pickWeighted — contrato básico', () => {
  const cands = [NEVER('a'), ALWAYS_RIGHT('b'), ALWAYS_WRONG('c'), HALF_WRONG('d'), NEVER('e')];

  it('k ≤ 0 → []', () => {
    expect(pickWeighted(cands, 0, mulberry32(1))).toEqual([]);
    expect(pickWeighted(cands, -3, mulberry32(1))).toEqual([]);
  });

  it('candidatos vazios → []', () => {
    expect(pickWeighted([], 5, mulberry32(1))).toEqual([]);
  });

  it('k == n e k > n devolvem todos os ids, sem repetição', () => {
    const all = cands.map((c) => c.id).sort();
    expect([...pickWeighted(cands, 5, mulberry32(2))].sort()).toEqual(all);
    expect([...pickWeighted(cands, 50, mulberry32(3))].sort()).toEqual(all);
  });

  it('sem repetição e só ids do conjunto, para todo k de 1 a n', () => {
    const ids = new Set(cands.map((c) => c.id));
    const rng = mulberry32(4);
    for (let iter = 0; iter < 200; iter++) {
      for (let k = 1; k <= cands.length; k++) {
        const r = pickWeighted(cands, k, rng);
        expect(r).toHaveLength(k);
        expect(new Set(r).size).toBe(k);
        for (const id of r) expect(ids.has(id)).toBe(true);
      }
    }
  });

  it('k=2 de 3 devolve 2 ids distintos', () => {
    const three = [NEVER('x'), ALWAYS_RIGHT('y'), ALWAYS_WRONG('z')];
    const rng = mulberry32(5);
    for (let i = 0; i < 500; i++) {
      const r = pickWeighted(three, 2, rng);
      expect(r).toHaveLength(2);
      expect(r[0]).not.toBe(r[1]);
    }
  });

  it('determinístico para o mesmo rng (mesma semente → mesmo resultado)', () => {
    const r1 = pickWeighted(cands, 3, mulberry32(99));
    const r2 = pickWeighted(cands, 3, mulberry32(99));
    expect(r1).toEqual(r2);
  });

  it('não muta os candidatos', () => {
    const input = cands.map((c) => ({ ...c }));
    const snapshot = JSON.parse(JSON.stringify(input)) as unknown;
    pickWeighted(input, 3, mulberry32(6));
    expect(input).toEqual(snapshot);
  });
});

describe('pickWeighted — estatística (rng semeado, 5.000 execuções, k=1)', () => {
  it('nunca respondida (w=5) vs sempre certa (w=1) → ~5/6 para a nunca respondida', () => {
    const p1 = frequency([NEVER('n'), ALWAYS_RIGHT('r')], 'n', 11);
    expect(Math.abs(p1 - 5 / 6)).toBeLessThanOrEqual(0.04);
    // a posição no array não importa
    const p2 = frequency([ALWAYS_RIGHT('r'), NEVER('n')], 'n', 12);
    expect(Math.abs(p2 - 5 / 6)).toBeLessThanOrEqual(0.04);
  });

  it('errou sempre (w=5) vs acertou sempre (w=1) → ~5/6 para a errada', () => {
    const p = frequency([ALWAYS_RIGHT('r'), ALWAYS_WRONG('w')], 'w', 13);
    expect(Math.abs(p - 5 / 6)).toBeLessThanOrEqual(0.04);
  });

  it('errou metade (w=3) vs acertou sempre (w=1) → ~3/4', () => {
    const p = frequency([HALF_WRONG('h'), ALWAYS_RIGHT('r')], 'h', 14);
    expect(Math.abs(p - 3 / 4)).toBeLessThanOrEqual(0.04);
  });

  it('nunca respondida e errou sempre têm o mesmo peso (score 1) → ~1/2', () => {
    const p = frequency([NEVER('n'), ALWAYS_WRONG('w')], 'n', 15);
    expect(Math.abs(p - 1 / 2)).toBeLessThanOrEqual(0.04);
  });

  it('a dominada nunca tem probabilidade 0 (w ≥ 1): aparece em 5.000 execuções', () => {
    const p = frequency([NEVER('n'), ALWAYS_RIGHT('r')], 'r', 16);
    expect(p).toBeGreaterThan(0);
    // 5 nunca respondidas contra 1 sempre certa: 1/26 ≈ 3,8%
    const many = [NEVER('a'), NEVER('b'), NEVER('c'), NEVER('d'), NEVER('e'), ALWAYS_RIGHT('r')];
    const q = frequency(many, 'r', 17);
    expect(q).toBeGreaterThan(0);
    expect(Math.abs(q - 1 / 26)).toBeLessThanOrEqual(0.04);
  });
});

describe('shuffle', () => {
  it('não muta a entrada e devolve um array novo', () => {
    const arr = [1, 2, 3, 4, 5];
    const out = shuffle(arr, mulberry32(1));
    expect(arr).toEqual([1, 2, 3, 4, 5]);
    expect(out).not.toBe(arr);
  });

  it('preserva o multiset (inclusive repetidos)', () => {
    const arr = ['a', 'b', 'b', 'c', 'd', 'd', 'd'];
    const rng = mulberry32(2);
    for (let i = 0; i < 100; i++) {
      const out = shuffle(arr, rng);
      expect([...out].sort()).toEqual([...arr].sort());
    }
  });

  it('vazio e unitário', () => {
    expect(shuffle([], mulberry32(3))).toEqual([]);
    expect(shuffle([42], mulberry32(3))).toEqual([42]);
  });

  it('determinístico por rng', () => {
    const arr = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffle(arr, mulberry32(77))).toEqual(shuffle(arr, mulberry32(77)));
  });

  it('preserva a identidade dos objetos', () => {
    const objs = [{ k: 1 }, { k: 2 }, { k: 3 }];
    const out = shuffle(objs, mulberry32(4));
    for (const o of objs) expect(out).toContain(o);
  });

  it('distribuição ~uniforme: em 6.000 execuções com n=3, o primeiro elemento cai ~2.000 vezes em cada posição', () => {
    const rng = mulberry32(5);
    const pos = [0, 0, 0];
    const perms = new Map<string, number>();
    for (let i = 0; i < 6000; i++) {
      const out = shuffle(['a', 'b', 'c'], rng);
      const at = out.indexOf('a');
      pos[at] = (pos[at] ?? 0) + 1;
      const key = out.join('');
      perms.set(key, (perms.get(key) ?? 0) + 1);
    }
    for (const c of pos) {
      expect(c).toBeGreaterThan(1700);
      expect(c).toBeLessThan(2300);
    }
    // as 6 permutações aparecem, cada uma ~1.000 vezes
    expect(perms.size).toBe(6);
    for (const c of perms.values()) {
      expect(c).toBeGreaterThan(750);
      expect(c).toBeLessThan(1250);
    }
  });
});
