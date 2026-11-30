import { describe, expect, it } from 'vitest';
import { RATING, SM2_INITIAL, sm2, type Rating, type Sm2State } from './sm2.js';

const DAY_MS = 86_400_000;
const NOW = new Date('2026-01-15T12:34:56.789Z');

function state(ease: number, intervalDays: number, repetitions: number): Sm2State {
  return { ease, intervalDays, repetitions };
}

function review(s: Sm2State, q: Rating, now: Date = NOW): Sm2State {
  const { ease, intervalDays, repetitions } = sm2(s, q, now);
  return { ease, intervalDays, repetitions };
}

describe('constantes', () => {
  it('RATING mapeia os botões para q (spec §5.1)', () => {
    expect(RATING).toEqual({ again: 1, hard: 3, good: 4, easy: 5 });
  });

  it('SM2_INITIAL é ease 2.5, intervalo 0, repetições 0', () => {
    expect(SM2_INITIAL).toEqual({ ease: 2.5, intervalDays: 0, repetitions: 0 });
  });
});

describe('progressão do intervalo', () => {
  it('1ª good: interval 1, reps 1, ease inalterado', () => {
    expect(review(SM2_INITIAL, RATING.good)).toEqual(state(2.5, 1, 1));
  });

  it('good x3 a partir do inicial: intervalos 1, 6, 15', () => {
    const r1 = review(SM2_INITIAL, RATING.good);
    const r2 = review(r1, RATING.good);
    const r3 = review(r2, RATING.good);
    expect([r1.intervalDays, r2.intervalDays, r3.intervalDays]).toEqual([1, 6, 15]);
    expect([r1.repetitions, r2.repetitions, r3.repetitions]).toEqual([1, 2, 3]);
    expect(r3.ease).toBe(2.5);
  });

  it('4ª good continua multiplicando pelo ease: 15 * 2.5 = 37.5 -> 38', () => {
    expect(review(state(2.5, 15, 3), RATING.good)).toEqual(state(2.5, 38, 4));
  });

  it('reps 1 e 2 ignoram o intervalo anterior (1 e 6 fixos)', () => {
    expect(review(state(2.5, 40, 0), RATING.good).intervalDays).toBe(1);
    expect(review(state(1.3, 40, 1), RATING.good).intervalDays).toBe(6);
  });

  it('hard (q=3) conta como acerto: incrementa reps', () => {
    expect(review(SM2_INITIAL, RATING.hard)).toEqual(state(2.36, 1, 1));
    expect(review(state(2.5, 1, 1), RATING.hard)).toEqual(state(2.36, 6, 2));
  });

  it('hard na 3ª revisão usa o ease ANTERIOR: round(6 * 2.5) = 15, não round(6 * 2.36) = 14', () => {
    expect(review(state(2.5, 6, 2), RATING.hard)).toEqual(state(2.36, 15, 3));
  });

  it('easy na 3ª revisão usa o ease ANTERIOR: round(6 * 2.5) = 15, não round(6 * 2.6) = 16', () => {
    expect(review(state(2.5, 6, 2), RATING.easy)).toEqual(state(2.6, 15, 3));
  });

  it('arredonda o intervalo para o inteiro mais próximo', () => {
    expect(review(state(1.3, 7, 3), RATING.good).intervalDays).toBe(9); // 9.1
    expect(review(state(1.7, 11, 3), RATING.good).intervalDays).toBe(19); // 18.7
    expect(review(state(2.36, 15, 3), RATING.good).intervalDays).toBe(35); // 35.4
  });
});

describe('again (q < 3)', () => {
  it('q=1 a partir do inicial: reps 0, interval 1, ease -0.54', () => {
    expect(review(SM2_INITIAL, RATING.again)).toEqual(state(1.96, 1, 0));
  });

  it('again após cartão maduro zera reps e volta o intervalo para 1', () => {
    expect(review(state(2.5, 120, 7), RATING.again)).toEqual(state(1.96, 1, 0));
  });

  it('após again, o próximo good recomeça a sequência 1, 6', () => {
    const lapsed = review(state(2.5, 120, 7), RATING.again);
    const r1 = review(lapsed, RATING.good);
    const r2 = review(r1, RATING.good);
    expect(r1).toEqual(state(1.96, 1, 1));
    expect(r2).toEqual(state(1.96, 6, 2));
  });
});

describe('ease', () => {
  it('good (q=4): delta 0', () => {
    expect(review(state(2.5, 6, 2), RATING.good).ease).toBe(2.5);
  });

  it('easy (q=5): +0.1', () => {
    expect(review(SM2_INITIAL, RATING.easy)).toEqual(state(2.6, 1, 1));
  });

  it('hard (q=3): -0.14', () => {
    expect(review(SM2_INITIAL, RATING.hard).ease).toBe(2.36);
  });

  it('ease não tem teto: easy repetido segue subindo', () => {
    let s: Sm2State = SM2_INITIAL;
    for (let i = 0; i < 10; i++) s = review(s, RATING.easy);
    expect(s.ease).toBe(3.5);
  });

  it('hard repetido: valores exatos a 2 casas e piso em 1.3', () => {
    const expected = [2.36, 2.22, 2.08, 1.94, 1.8, 1.66, 1.52, 1.38, 1.3, 1.3];
    let s: Sm2State = SM2_INITIAL;
    const eases: number[] = [];
    for (let i = 0; i < expected.length; i++) {
      s = review(s, RATING.hard);
      eases.push(s.ease);
    }
    expect(eases).toEqual(expected);
  });

  it('again repetido: 1.96, 1.42, depois piso 1.3 para sempre', () => {
    let s: Sm2State = SM2_INITIAL;
    const eases: number[] = [];
    for (let i = 0; i < 50; i++) {
      s = review(s, RATING.again);
      eases.push(s.ease);
    }
    expect(eases.slice(0, 3)).toEqual([1.96, 1.42, 1.3]);
    expect(Math.min(...eases)).toBe(1.3);
    expect(s).toEqual(state(1.3, 1, 0));
  });

  it('no piso, easy sobe para 1.4', () => {
    expect(review(state(1.3, 1, 0), RATING.easy).ease).toBe(1.4);
  });

  it('arredonda o ease a 2 casas', () => {
    expect(review(state(2.123, 6, 2), RATING.good).ease).toBe(2.12);
    expect(review(state(2.127, 6, 2), RATING.good).ease).toBe(2.13);
  });
});

describe('nextReview', () => {
  it('é now + intervalDays * 86_400_000 ms, exato em UTC', () => {
    const r = sm2(state(2.5, 1, 1), RATING.good, NOW);
    expect(r.intervalDays).toBe(6);
    expect(r.nextReview).toBeInstanceOf(Date);
    expect(r.nextReview.getTime()).toBe(NOW.getTime() + 6 * DAY_MS);
    expect(r.nextReview.toISOString()).toBe('2026-01-21T12:34:56.789Z');
  });

  it('again agenda para exatamente 1 dia depois', () => {
    const r = sm2(state(2.5, 120, 7), RATING.again, NOW);
    expect(r.nextReview.getTime()).toBe(NOW.getTime() + DAY_MS);
  });

  it('não é afetado por horário de verão (aritmética em ms, não em dia local)', () => {
    // Atravessa a mudança de DST dos EUA (2026-03-08) e da UE (2026-03-29).
    const now = new Date('2026-03-01T00:00:00.000Z');
    const r = sm2(state(2.5, 15, 3), RATING.good, now);
    expect(r.intervalDays).toBe(38);
    expect(r.nextReview.toISOString()).toBe('2026-04-08T00:00:00.000Z');
  });

  it('retorna um Date novo e não muta now', () => {
    const now = new Date(NOW.getTime());
    const r = sm2(SM2_INITIAL, RATING.good, now);
    expect(r.nextReview).not.toBe(now);
    expect(now.getTime()).toBe(NOW.getTime());
  });
});

describe('pureza e imutabilidade', () => {
  it('não muta o estado de entrada (congelado)', () => {
    const input = Object.freeze(state(2.5, 6, 2));
    expect(() => sm2(input, RATING.hard, NOW)).not.toThrow();
    expect(input).toEqual(state(2.5, 6, 2));
  });

  it('não muta SM2_INITIAL', () => {
    sm2(SM2_INITIAL, RATING.again, NOW);
    sm2(SM2_INITIAL, RATING.easy, NOW);
    expect(SM2_INITIAL).toEqual({ ease: 2.5, intervalDays: 0, repetitions: 0 });
  });

  it('retorna objeto novo, não a referência de entrada', () => {
    const input = state(2.5, 6, 2);
    expect(sm2(input, RATING.good, NOW)).not.toBe(input);
  });

  it('é determinística: mesma entrada, mesma saída', () => {
    const a = sm2(state(2.2, 10, 4), RATING.hard, NOW);
    const b = sm2(state(2.2, 10, 4), RATING.hard, NOW);
    expect(a).toEqual(b);
  });
});

describe('q inválido', () => {
  it.each([0, 2, 6, 4.5, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'lança RangeError para q=%s',
    (q) => {
      expect(() => sm2(SM2_INITIAL, q as Rating, NOW)).toThrow(RangeError);
    },
  );

  it('lança para q string ("4")', () => {
    expect(() => sm2(SM2_INITIAL, '4' as unknown as Rating, NOW)).toThrow(RangeError);
  });

  it('não muta o estado quando lança', () => {
    const input = state(2.5, 6, 2);
    expect(() => sm2(input, 2 as number as Rating, NOW)).toThrow(RangeError);
    expect(input).toEqual(state(2.5, 6, 2));
  });
});

describe('invariantes (varredura)', () => {
  const ratings: Rating[] = [1, 3, 4, 5];
  const eases = [1.3, 1.31, 1.5, 1.96, 2.36, 2.5, 3.1];
  // intervalDays 0 com reps >= 2 é estado inconsistente (não especificado); fica fora.
  const intervals = [1, 6, 15, 100, 3650];
  const reps = [0, 1, 2, 3, 10];

  it('para todo estado e q válido: ease >= 1.3 com 2 casas, interval inteiro >= 1, reps e nextReview coerentes', () => {
    for (const ease of eases)
      for (const intervalDays of intervals)
        for (const repetitions of reps)
          for (const q of ratings) {
            const r = sm2({ ease, intervalDays, repetitions }, q, NOW);
            const ctx = JSON.stringify({ ease, intervalDays, repetitions, q, r });
            expect(r.ease, ctx).toBeGreaterThanOrEqual(1.3);
            expect(Math.round(r.ease * 100) / 100, ctx).toBe(r.ease);
            expect(Number.isInteger(r.intervalDays), ctx).toBe(true);
            expect(r.intervalDays, ctx).toBeGreaterThanOrEqual(1);
            expect(r.repetitions, ctx).toBe(q < 3 ? 0 : repetitions + 1);
            expect(r.nextReview.getTime(), ctx).toBe(NOW.getTime() + r.intervalDays * DAY_MS);
          }
  });
});
