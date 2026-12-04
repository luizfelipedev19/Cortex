import { describe, expect, it } from 'vitest';
import { distributeByDomain, domainBreakdown, scoreExam, validateScale } from './exam-score.js';

// ---------------------------------------------------------------------------
// distributeByDomain (ADR 0004 §Regras de domínio "Distribuição"; especificação §5.3)
// ---------------------------------------------------------------------------

const AWS = [
  { id: 'd1', weight: 30 },
  { id: 'd2', weight: 26 },
  { id: 'd3', weight: 24 },
  { id: 'd4', weight: 20 },
];
const PLENTY = { d1: 1000, d2: 1000, d3: 1000, d4: 1000 };

function sum(rec: Record<string, number>): number {
  return Object.values(rec).reduce((a, b) => a + b, 0);
}

/** mulberry32: rng semeado, só para gerar casos de propriedade. */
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

describe('distributeByDomain — cota inicial (Hamilton)', () => {
  it('n=65, pesos 30/26/24/20 → 19/17/16/13 (restos 0,5/0,9/0,6/0: sobras vão para 0,9 e 0,6)', () => {
    const r = distributeByDomain(65, AWS, PLENTY);
    expect(r.requested).toEqual({ d1: 19, d2: 17, d3: 16, d4: 13 });
    expect(r.perDomain).toEqual({ d1: 19, d2: 17, d3: 16, d4: 13 });
    expect(r.total).toBe(65);
    expect(r.shortfall).toEqual([]);
  });

  it('n=100, pesos somando 100 → cotas exatas 30/26/24/20', () => {
    const r = distributeByDomain(100, AWS, PLENTY);
    expect(r.requested).toEqual({ d1: 30, d2: 26, d3: 24, d4: 20 });
    expect(r.perDomain).toEqual({ d1: 30, d2: 26, d3: 24, d4: 20 });
    expect(r.total).toBe(100);
  });

  it('pesos que somam ≠ 100 são normalizados: 50/30, n=10 → 6,25/3,75 → 6/4', () => {
    const r = distributeByDomain(
      10,
      [
        { id: 'a', weight: 50 },
        { id: 'b', weight: 30 },
      ],
      { a: 100, b: 100 },
    );
    expect(r.requested).toEqual({ a: 6, b: 4 });
    expect(r.total).toBe(10);
  });

  it('pesos 3/1 (soma 4), n=8 → 6/2', () => {
    const r = distributeByDomain(
      8,
      [
        { id: 'a', weight: 3 },
        { id: 'b', weight: 1 },
      ],
      { a: 100, b: 100 },
    );
    expect(r.requested).toEqual({ a: 6, b: 2 });
  });

  it('1/1/1, n=10 → empate de resto e de peso: sobra vai para o primeiro do array (4/3/3)', () => {
    const r = distributeByDomain(
      10,
      [
        { id: 'a', weight: 1 },
        { id: 'b', weight: 1 },
        { id: 'c', weight: 1 },
      ],
      { a: 100, b: 100, c: 100 },
    );
    expect(r.requested).toEqual({ a: 4, b: 3, c: 3 });
  });

  it('a ordem do array decide o empate de peso: c/b/a, n=10 → c fica com 4', () => {
    const r = distributeByDomain(
      10,
      [
        { id: 'c', weight: 1 },
        { id: 'b', weight: 1 },
        { id: 'a', weight: 1 },
      ],
      { a: 100, b: 100, c: 100 },
    );
    expect(r.requested).toEqual({ c: 4, b: 3, a: 3 });
  });

  it('empate de resto vai para o MAIOR peso antes da ordem do array: [a:1, b:3], n=2 → 0,5/1,5 → a 0, b 2', () => {
    const r = distributeByDomain(
      2,
      [
        { id: 'a', weight: 1 },
        { id: 'b', weight: 3 },
      ],
      { a: 100, b: 100 },
    );
    expect(r.requested).toEqual({ a: 0, b: 2 });
  });

  it('empate exato que o float quebra errado: [a:1, b:4, c:1], n=2 → restos todos 1/3 → maior peso (b) leva: 0/2/0', () => {
    // 2·4/6 − 1 = 0,33333333333333326 em float, menor que 2·1/6 = 0,3333333333333333.
    // A regra exige comparar o resto exato (n·w mod Σw), não o float.
    const r = distributeByDomain(
      2,
      [
        { id: 'a', weight: 1 },
        { id: 'b', weight: 4 },
        { id: 'c', weight: 1 },
      ],
      { a: 100, b: 100, c: 100 },
    );
    expect(r.requested).toEqual({ a: 0, b: 2, c: 0 });
  });

  it('peso 0 → 0, mesmo com questões disponíveis: [a:50, b:0, c:50], n=5 → 3/0/2', () => {
    const r = distributeByDomain(
      5,
      [
        { id: 'a', weight: 50 },
        { id: 'b', weight: 0 },
        { id: 'c', weight: 50 },
      ],
      { a: 100, b: 100, c: 100 },
    );
    expect(r.requested).toEqual({ a: 3, b: 0, c: 2 });
    expect(r.perDomain).toEqual({ a: 3, b: 0, c: 2 });
    expect(r.total).toBe(5);
  });

  it('peso 0 nunca recebe redistribuição de déficit', () => {
    const r = distributeByDomain(
      10,
      [
        { id: 'a', weight: 50 },
        { id: 'z', weight: 0 },
        { id: 'c', weight: 50 },
      ],
      { a: 2, z: 100, c: 3 },
    );
    expect(r.perDomain).toEqual({ a: 2, z: 0, c: 3 });
    expect(r.total).toBe(5);
  });

  it('n=1 vai para o maior peso (que não é o primeiro): [20, 50, 30] → b', () => {
    const r = distributeByDomain(
      1,
      [
        { id: 'a', weight: 20 },
        { id: 'b', weight: 50 },
        { id: 'c', weight: 30 },
      ],
      { a: 10, b: 10, c: 10 },
    );
    expect(r.requested).toEqual({ a: 0, b: 1, c: 0 });
    expect(r.perDomain).toEqual({ a: 0, b: 1, c: 0 });
    expect(r.total).toBe(1);
  });

  it('n=0 → tudo 0, sem shortfall', () => {
    const r = distributeByDomain(0, AWS, PLENTY);
    expect(r.requested).toEqual({ d1: 0, d2: 0, d3: 0, d4: 0 });
    expect(r.perDomain).toEqual({ d1: 0, d2: 0, d3: 0, d4: 0 });
    expect(r.total).toBe(0);
    expect(r.shortfall).toEqual([]);
  });

  it('soma de pesos 0 → tudo 0, sem lançar', () => {
    const r = distributeByDomain(
      10,
      [
        { id: 'a', weight: 0 },
        { id: 'b', weight: 0 },
      ],
      { a: 10, b: 10 },
    );
    expect(r.requested).toEqual({ a: 0, b: 0 });
    expect(r.perDomain).toEqual({ a: 0, b: 0 });
    expect(r.total).toBe(0);
    expect(r.shortfall).toEqual([]);
  });

  it('lista de domínios vazia → total 0', () => {
    const r = distributeByDomain(10, [], {});
    expect(r.total).toBe(0);
    expect(sum(r.perDomain)).toBe(0);
    expect(r.shortfall).toEqual([]);
  });
});

describe('distributeByDomain — déficit e redistribuição', () => {
  it('d1 com só 10 (cota 19): déficit 9 vai para d2/d3/d4 por peso 26/24/20 → 10/20/19/16', () => {
    // 9·26/70 = 3,34; 9·24/70 = 3,09; 9·20/70 = 2,57 → pisos 3/3/2 = 8; sobra 1 → maior resto (d4, 0,57).
    // Mesmo resultado se o restante (55) for redistribuído por Hamilton: 20,43/18,86/15,71 → 20/19/16.
    const r = distributeByDomain(65, AWS, { d1: 10, d2: 100, d3: 100, d4: 100 });
    expect(r.requested).toEqual({ d1: 19, d2: 17, d3: 16, d4: 13 });
    expect(r.perDomain).toEqual({ d1: 10, d2: 20, d3: 19, d4: 16 });
    expect(r.total).toBe(65);
    expect(r.shortfall).toEqual([{ domainId: 'd1', requested: 19, available: 10 }]);
  });

  it('domínio sem sobra (available == cota) não recebe déficit: d1=0, d2=17 → 0/17/26/22', () => {
    // Déficit 19 entre d3/d4 (24/20): 10,36/8,64 → 10/8 + sobra para d4 (0,64) → +10/+9.
    const r = distributeByDomain(65, AWS, { d1: 0, d2: 17, d3: 100, d4: 100 });
    expect(r.perDomain).toEqual({ d1: 0, d2: 17, d3: 26, d4: 22 });
    expect(r.total).toBe(65);
    expect(r.shortfall).toEqual([{ domainId: 'd1', requested: 19, available: 0 }]);
  });

  it('sobra limitada no meio da redistribuição continua até acabar: d1=0, d3=18 → 0/27/18/20', () => {
    // Déficit 19 em d2/d3/d4 (26/24/20): 7,06/6,51/5,43 → 7/7/5; d3 só tem sobra 2 → excedente 5
    // vai para d2/d4 (26/20): 2,83/2,17 → 3/2. d2 = 17+7+3 = 27, d4 = 13+5+2 = 20.
    const r = distributeByDomain(65, AWS, { d1: 0, d2: 100, d3: 18, d4: 100 });
    expect(r.perDomain).toEqual({ d1: 0, d2: 27, d3: 18, d4: 20 });
    expect(r.total).toBe(65);
  });

  it('total disponível < n → aloca tudo o que existe e total < n', () => {
    const r = distributeByDomain(65, AWS, { d1: 5, d2: 5, d3: 5, d4: 5 });
    expect(r.perDomain).toEqual({ d1: 5, d2: 5, d3: 5, d4: 5 });
    expect(r.total).toBe(20);
    expect(r.requested).toEqual({ d1: 19, d2: 17, d3: 16, d4: 13 });
    expect(r.shortfall).toHaveLength(4);
    expect(r.shortfall).toEqual(
      expect.arrayContaining([
        { domainId: 'd1', requested: 19, available: 5 },
        { domainId: 'd2', requested: 17, available: 5 },
        { domainId: 'd3', requested: 16, available: 5 },
        { domainId: 'd4', requested: 13, available: 5 },
      ]),
    );
  });

  it('todos com available 0 → total 0 e shortfall em todos', () => {
    const r = distributeByDomain(65, AWS, { d1: 0, d2: 0, d3: 0, d4: 0 });
    expect(r.perDomain).toEqual({ d1: 0, d2: 0, d3: 0, d4: 0 });
    expect(r.total).toBe(0);
    expect(r.shortfall).toHaveLength(4);
  });

  it('domínio ausente em available conta como 0', () => {
    const r = distributeByDomain(65, AWS, { d2: 100, d3: 100, d4: 100 });
    expect(r.perDomain.d1).toBe(0);
    expect(r.total).toBe(65);
    expect(r.shortfall).toEqual([{ domainId: 'd1', requested: 19, available: 0 }]);
  });

  it('shortfall usa os valores originais e só lista requested > available (igual não entra)', () => {
    const r = distributeByDomain(65, AWS, { d1: 19, d2: 16, d3: 100, d4: 100 });
    expect(r.shortfall).toEqual([{ domainId: 'd2', requested: 17, available: 16 }]);
    expect(r.perDomain.d1).toBe(19);
    expect(r.total).toBe(65);
  });
});

describe('distributeByDomain — propriedades (casos aleatórios semeados)', () => {
  it('soma fecha, respeita n e available, requested é piso ou teto da cota', () => {
    const rng = mulberry32(42);
    const int = (lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
    for (let iter = 0; iter < 500; iter++) {
      const k = int(1, 8);
      const domains = Array.from({ length: k }, (_, i) => ({
        id: `x${i}`,
        weight: rng() < 0.15 ? 0 : int(1, 60),
      }));
      const available: Record<string, number> = {};
      for (const d of domains) if (rng() < 0.9) available[d.id] = int(0, 60);
      const n = int(0, 200);

      const r = distributeByDomain(n, domains, available);
      const W = domains.reduce((a, d) => a + d.weight, 0);
      const availPositive = domains
        .filter((d) => d.weight > 0)
        .reduce((a, d) => a + (available[d.id] ?? 0), 0);

      expect(r.total).toBe(sum(r.perDomain));
      expect(r.total).toBeLessThanOrEqual(n);
      expect(r.total).toBe(W === 0 ? 0 : Math.min(n, availPositive));
      expect(sum(r.requested)).toBe(W === 0 ? 0 : n);

      for (const d of domains) {
        const alloc = r.perDomain[d.id];
        const req = r.requested[d.id];
        const av = available[d.id] ?? 0;
        expect(alloc).toBeDefined();
        expect(req).toBeDefined();
        if (alloc === undefined || req === undefined) continue;
        expect(Number.isInteger(alloc)).toBe(true);
        expect(alloc).toBeGreaterThanOrEqual(0);
        expect(alloc).toBeLessThanOrEqual(av);
        if (d.weight === 0 || W === 0) {
          expect(req).toBe(0);
          expect(alloc).toBe(0);
        } else {
          // piso ou teto de n·w/W, em inteiros
          const floorQ = Math.floor((n * d.weight) / W);
          expect(req === floorQ || req === floorQ + 1).toBe(true);
          if ((n * d.weight) % W === 0) expect(req).toBe(floorQ);
        }
        // domínio sem déficit nunca recebe menos que a cota
        if (av >= req) expect(alloc).toBeGreaterThanOrEqual(req);
        // shortfall exatamente quando requested > available
        const sf = r.shortfall.filter((s) => s.domainId === d.id);
        if (req > av) expect(sf).toEqual([{ domainId: d.id, requested: req, available: av }]);
        else expect(sf).toEqual([]);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// scoreExam (ADR 0004 §Nota; especificação §5.2)
// ---------------------------------------------------------------------------

const DEFAULT_SCALE = { min: 100, max: 1000, pass: 720 };

/** `earned` de peso acertado e `total − earned` errado, em itens de peso 1. */
function unitItems(earned: number, total: number): { weight: number; isCorrect: boolean }[] {
  return Array.from({ length: total }, (_, i) => ({ weight: 1, isCorrect: i < earned }));
}

/** Dois itens: um acertado com peso `earned` e um errado com o restante. */
function twoItems(earned: number, total: number): { weight: number; isCorrect: boolean }[] {
  const items = [];
  if (earned > 0) items.push({ weight: earned, isCorrect: true });
  if (total - earned > 0) items.push({ weight: total - earned, isCorrect: false });
  return items;
}

describe('scoreExam', () => {
  it('0% → min, reprovado', () => {
    const r = scoreExam(unitItems(0, 10), DEFAULT_SCALE);
    expect(r).toEqual({ earnedWeight: 0, totalWeight: 10, pct: 0, scaled: 100, passed: false });
  });

  it('100% → max, aprovado', () => {
    const r = scoreExam(unitItems(10, 10), DEFAULT_SCALE);
    expect(r).toEqual({ earnedWeight: 10, totalWeight: 10, pct: 1, scaled: 1000, passed: true });
  });

  it('sem itens (total 0) → scaled = min, pct 0, sem lançar', () => {
    const r = scoreExam([], DEFAULT_SCALE);
    expect(r).toEqual({ earnedWeight: 0, totalWeight: 0, pct: 0, scaled: 100, passed: false });
  });

  it('exatamente 720 aprova: 31/45 → 900·31/45 = 620 → 720', () => {
    const r = scoreExam(unitItems(31, 45), DEFAULT_SCALE);
    expect(r.scaled).toBe(720);
    expect(r.passed).toBe(true);
    expect(r.pct).toBeCloseTo(31 / 45, 12);
  });

  it('719 reprova (619/900) e 721 aprova (621/900)', () => {
    const low = scoreExam(twoItems(619, 900), DEFAULT_SCALE);
    expect(low.scaled).toBe(719);
    expect(low.passed).toBe(false);
    const high = scoreExam(twoItems(621, 900), DEFAULT_SCALE);
    expect(high.scaled).toBe(721);
    expect(high.passed).toBe(true);
  });

  it('meio para cima cai em 720: 1239/1800 → 619,5 → 620 → 720 aprovado', () => {
    const r = scoreExam(twoItems(1239, 1800), DEFAULT_SCALE);
    expect(r.scaled).toBe(720);
    expect(r.passed).toBe(true);
  });

  it('logo abaixo do meio fica em 719: 2477/3600 → 619,25 → 719 reprovado; 2478/3600 → 619,5 → 720', () => {
    expect(scoreExam(twoItems(2477, 3600), DEFAULT_SCALE)).toMatchObject({ scaled: 719, passed: false });
    expect(scoreExam(twoItems(2478, 3600), DEFAULT_SCALE)).toMatchObject({ scaled: 720, passed: true });
  });

  it('meio exato que o float erra: 13/24 → 900·13/24 = 487,5 → 588 (float daria 587)', () => {
    expect(scoreExam(unitItems(13, 24), DEFAULT_SCALE).scaled).toBe(588);
    expect(scoreExam(unitItems(37, 72), DEFAULT_SCALE).scaled).toBe(563);
  });

  it('meio para cima com (max−min) ímpar e total par: escala 0–3, 1/2 → 1,5 → 2 (aprova com pass 2)', () => {
    const r = scoreExam(unitItems(1, 2), { min: 0, max: 3, pass: 2 });
    expect(r.scaled).toBe(2);
    expect(r.passed).toBe(true);
  });

  it('pesos diferentes: item de peso 3 acertado vale 3x', () => {
    const a = scoreExam(
      [
        { weight: 3, isCorrect: true },
        { weight: 1, isCorrect: false },
      ],
      DEFAULT_SCALE,
    );
    // 900·3/4 = 675 → 775
    expect(a).toEqual({ earnedWeight: 3, totalWeight: 4, pct: 0.75, scaled: 775, passed: true });
    const b = scoreExam(
      [
        { weight: 3, isCorrect: false },
        { weight: 1, isCorrect: true },
      ],
      DEFAULT_SCALE,
    );
    // 900·1/4 = 225 → 325
    expect(b).toEqual({ earnedWeight: 1, totalWeight: 4, pct: 0.25, scaled: 325, passed: false });
  });

  it('escala 0–100 aprova 70: 7/10 → 70 aprovado; 69/100 → 69 reprovado', () => {
    const s = { min: 0, max: 100, pass: 70 };
    expect(scoreExam(unitItems(7, 10), s)).toMatchObject({ scaled: 70, passed: true });
    expect(scoreExam(unitItems(69, 100), s)).toMatchObject({ scaled: 69, passed: false });
  });

  it('escala 200–800 aprova 500: 1/2 → 500; 599/1200 → 299,5 sobe → 500; 598/1200 → 499', () => {
    const s = { min: 200, max: 800, pass: 500 };
    expect(scoreExam(unitItems(1, 2), s)).toMatchObject({ scaled: 500, passed: true });
    expect(scoreExam(twoItems(599, 1200), s)).toMatchObject({ scaled: 500, passed: true });
    expect(scoreExam(twoItems(598, 1200), s)).toMatchObject({ scaled: 499, passed: false });
    expect(scoreExam(twoItems(1, 1200), s).scaled).toBe(201); // 0,5 → 1
  });

  it('item único: acerto → max; erro → min', () => {
    expect(scoreExam([{ weight: 2, isCorrect: true }], DEFAULT_SCALE)).toEqual({
      earnedWeight: 2,
      totalWeight: 2,
      pct: 1,
      scaled: 1000,
      passed: true,
    });
    expect(scoreExam([{ weight: 2, isCorrect: false }], DEFAULT_SCALE)).toEqual({
      earnedWeight: 0,
      totalWeight: 2,
      pct: 0,
      scaled: 100,
      passed: false,
    });
  });

  it('1000 itens, sem erro de float: 689/1000 → 620,1 → 720; peso 3 com 333 certos → 299,7 → 400', () => {
    const a = scoreExam(unitItems(689, 1000), DEFAULT_SCALE);
    expect(a.earnedWeight).toBe(689);
    expect(a.totalWeight).toBe(1000);
    expect(a.scaled).toBe(720);
    expect(a.passed).toBe(true);

    const b = scoreExam(
      Array.from({ length: 1000 }, (_, i) => ({ weight: 3, isCorrect: i < 333 })),
      DEFAULT_SCALE,
    );
    expect(b.earnedWeight).toBe(999);
    expect(b.totalWeight).toBe(3000);
    expect(b.scaled).toBe(400);
  });

  it('scaled é sempre inteiro dentro de [min, max] e bate com a fórmula inteira (propriedade)', () => {
    const rng = mulberry32(7);
    for (let iter = 0; iter < 2000; iter++) {
      const len = 1 + Math.floor(rng() * 30);
      const items = Array.from({ length: len }, () => ({
        weight: 1 + Math.floor(rng() * 5),
        isCorrect: rng() < 0.6,
      }));
      const r = scoreExam(items, DEFAULT_SCALE);
      const t = items.reduce((a, i) => a + i.weight, 0);
      const e = items.reduce((a, i) => a + (i.isCorrect ? i.weight : 0), 0);
      expect(r.totalWeight).toBe(t);
      expect(r.earnedWeight).toBe(e);
      expect(r.scaled).toBe(100 + Math.floor((2 * e * 900 + t) / (2 * t)));
      expect(r.passed).toBe(r.scaled >= 720);
    }
  });
});

// ---------------------------------------------------------------------------
// domainBreakdown (ADR 0004 §API "GET /exams/:id/result" byDomain)
// ---------------------------------------------------------------------------

describe('domainBreakdown', () => {
  it('agrupa por domainId na ordem da primeira aparição; null vira o grupo "sem domínio"', () => {
    const r = domainBreakdown([
      { domainId: 'd1', domainName: 'Seg', weight: 1, isCorrect: true },
      { domainId: null, domainName: null, weight: 2, isCorrect: false },
      { domainId: 'd2', domainName: 'Redes', weight: 1, isCorrect: false },
      { domainId: 'd1', domainName: 'Seg', weight: 3, isCorrect: false },
      { domainId: null, domainName: null, weight: 1, isCorrect: true },
      { domainId: 'd1', domainName: 'Seg', weight: 1, isCorrect: true },
    ]);
    expect(r).toHaveLength(3);
    expect(r.map((g) => g.domainId)).toEqual(['d1', null, 'd2']);
    expect(r[0]).toMatchObject({
      domainId: 'd1',
      name: 'Seg',
      total: 3,
      correct: 2,
      earnedWeight: 2,
      totalWeight: 5,
    });
    expect(r[0]?.pct).toBeCloseTo(0.4, 12);
    expect(r[1]).toMatchObject({
      domainId: null,
      name: null,
      total: 2,
      correct: 1,
      earnedWeight: 1,
      totalWeight: 3,
    });
    expect(r[1]?.pct).toBeCloseTo(1 / 3, 12);
    expect(r[2]).toMatchObject({
      domainId: 'd2',
      name: 'Redes',
      total: 1,
      correct: 0,
      earnedWeight: 0,
      totalWeight: 1,
      pct: 0,
    });
  });

  it('lista vazia → []', () => {
    expect(domainBreakdown([])).toEqual([]);
  });

  it('soma dos grupos fecha com o total do exame', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      domainId: i % 4 === 0 ? null : `d${i % 3}`,
      domainName: i % 4 === 0 ? null : `D${i % 3}`,
      weight: 1 + (i % 3),
      isCorrect: i % 2 === 0,
    }));
    const r = domainBreakdown(items);
    expect(r.reduce((a, g) => a + g.total, 0)).toBe(50);
    expect(r.reduce((a, g) => a + g.correct, 0)).toBe(25);
    expect(r.reduce((a, g) => a + g.totalWeight, 0)).toBe(items.reduce((a, i) => a + i.weight, 0));
    expect(new Set(r.map((g) => g.domainId)).size).toBe(r.length);
  });
});

// ---------------------------------------------------------------------------
// validateScale (ADR 0004 §Modelo de dados, tracks: 0 ≤ min < pass ≤ max ≤ 100000; target em [min, max])
// ---------------------------------------------------------------------------

type ScaleInput = Parameters<typeof validateScale>[0];
const NO_TARGET = null as unknown as ScaleInput['target'];

describe('validateScale', () => {
  it('padrão 100/720/1000 sem meta é válido (meta ausente ou null)', () => {
    expect(validateScale({ min: 100, pass: 720, max: 1000 })).toBeNull();
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: NO_TARGET })).toBeNull();
  });

  it('min 0 é válido; min negativo é invalid_scale', () => {
    expect(validateScale({ min: 0, pass: 70, max: 100 })).toBeNull();
    expect(validateScale({ min: -1, pass: 70, max: 100 })).toBe('invalid_scale');
  });

  it('pass == min é inválido; pass == min + 1 é válido', () => {
    expect(validateScale({ min: 100, pass: 100, max: 1000 })).toBe('invalid_scale');
    expect(validateScale({ min: 100, pass: 101, max: 1000 })).toBeNull();
  });

  it('pass == max é válido; pass > max é inválido', () => {
    expect(validateScale({ min: 100, pass: 1000, max: 1000 })).toBeNull();
    expect(validateScale({ min: 100, pass: 1001, max: 1000 })).toBe('invalid_scale');
  });

  it('pass < min é inválido; min > max é inválido', () => {
    expect(validateScale({ min: 500, pass: 400, max: 1000 })).toBe('invalid_scale');
    expect(validateScale({ min: 1000, pass: 1000, max: 100 })).toBe('invalid_scale');
  });

  it('max 100000 é válido; 100001 é inválido', () => {
    expect(validateScale({ min: 0, pass: 100000, max: 100000 })).toBeNull();
    expect(validateScale({ min: 0, pass: 500, max: 100001 })).toBe('invalid_scale');
  });

  it('target == min e target == max são válidos', () => {
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: 100 })).toBeNull();
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: 1000 })).toBeNull();
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: 850 })).toBeNull();
  });

  it('target fora de [min, max] é invalid_target_score', () => {
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: 99 })).toBe('invalid_target_score');
    expect(validateScale({ min: 100, pass: 720, max: 1000, target: 1001 })).toBe('invalid_target_score');
  });

  it('escala inválida tem precedência sobre a meta', () => {
    expect(validateScale({ min: 100, pass: 100, max: 1000, target: 5000 })).toBe('invalid_scale');
  });
});
