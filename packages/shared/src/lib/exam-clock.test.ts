import { describe, expect, it } from 'vitest';
import { EXAM_GRACE_MS, EXAM_MAX_QUESTIONS, EXAM_MAX_TIME_S, examClock } from './exam-clock.js';

// ADR 0004 §Máquina de estados: expired = limit != null && elapsed ≥ limit·1000 + EXAM_GRACE_MS.

const T0 = new Date('2026-12-03T12:00:00.000Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);

describe('constantes', () => {
  it('EXAM_GRACE_MS = 3000, EXAM_MAX_QUESTIONS = 200, EXAM_MAX_TIME_S = 21600', () => {
    expect(EXAM_GRACE_MS).toBe(3000);
    expect(EXAM_MAX_QUESTIONS).toBe(200);
    expect(EXAM_MAX_TIME_S).toBe(21600);
  });
});

describe('examClock — in_progress', () => {
  it('soma (now − resumedAt) ao acumulado', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 10_000, resumedAt: T0, timeLimitS: 600 },
      at(5_000),
    );
    expect(r).toEqual({ elapsedMs: 15_000, remainingMs: 585_000, expired: false });
  });

  it('sem limite → remainingMs null e nunca expira', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 0, resumedAt: T0, timeLimitS: null },
      at(10 * 3600_000),
    );
    expect(r).toEqual({ elapsedMs: 10 * 3600_000, remainingMs: null, expired: false });
  });

  it('exatamente no limite NÃO expira e remainingMs = 0', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 0, resumedAt: T0, timeLimitS: 60 },
      at(60_000),
    );
    expect(r).toEqual({ elapsedMs: 60_000, remainingMs: 0, expired: false });
  });

  it('limite + 2999 ms NÃO expira (carência) e remainingMs não fica negativo', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 0, resumedAt: T0, timeLimitS: 60 },
      at(60_000 + 2_999),
    );
    expect(r).toEqual({ elapsedMs: 62_999, remainingMs: 0, expired: false });
  });

  it('limite + 3000 ms expira', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 0, resumedAt: T0, timeLimitS: 60 },
      at(60_000 + EXAM_GRACE_MS),
    );
    expect(r).toEqual({ elapsedMs: 63_000, remainingMs: 0, expired: true });
  });

  it('a carência conta sobre o tempo acumulado de trechos anteriores', () => {
    // 50 s antes da pausa + 13 s agora = 63 s ≥ 60 s + 3 s
    expect(
      examClock({ status: 'in_progress', elapsedMs: 50_000, resumedAt: T0, timeLimitS: 60 }, at(13_000))
        .expired,
    ).toBe(true);
    expect(
      examClock({ status: 'in_progress', elapsedMs: 50_000, resumedAt: T0, timeLimitS: 60 }, at(12_999))
        .expired,
    ).toBe(false);
  });

  it('muito depois do prazo continua expirado, remainingMs 0', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 0, resumedAt: T0, timeLimitS: 60 },
      at(24 * 3600_000),
    );
    expect(r.expired).toBe(true);
    expect(r.remainingMs).toBe(0);
    expect(r.elapsedMs).toBe(24 * 3600_000);
  });

  it('relógio recuado (now < resumedAt) → soma 0', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 7_000, resumedAt: T0, timeLimitS: 60 },
      at(-5_000),
    );
    expect(r).toEqual({ elapsedMs: 7_000, remainingMs: 53_000, expired: false });
  });

  it('now == resumedAt → elapsed igual ao acumulado', () => {
    const r = examClock(
      { status: 'in_progress', elapsedMs: 1_234, resumedAt: T0, timeLimitS: 60 },
      T0,
    );
    expect(r).toEqual({ elapsedMs: 1_234, remainingMs: 58_766, expired: false });
  });

  it('limite 0 não lança: no início remaining 0 e não expirado; após a carência expira', () => {
    const base = { status: 'in_progress' as const, elapsedMs: 0, resumedAt: T0, timeLimitS: 0 };
    expect(examClock(base, T0)).toEqual({ elapsedMs: 0, remainingMs: 0, expired: false });
    expect(examClock(base, at(2_999)).expired).toBe(false);
    expect(examClock(base, at(3_000)).expired).toBe(true);
  });

  it('limite máximo (21600 s): fronteira da carência', () => {
    const base = {
      status: 'in_progress' as const,
      elapsedMs: 0,
      resumedAt: T0,
      timeLimitS: EXAM_MAX_TIME_S,
    };
    expect(examClock(base, at(21_600_000 + 2_999)).expired).toBe(false);
    expect(examClock(base, at(21_600_000 + 3_000)).expired).toBe(true);
  });
});

describe('examClock — paused', () => {
  it('NÃO soma o tempo desde a pausa (resumedAt null)', () => {
    const r = examClock(
      { status: 'paused', elapsedMs: 30_000, resumedAt: null, timeLimitS: 60 },
      at(10 * 3600_000),
    );
    expect(r).toEqual({ elapsedMs: 30_000, remainingMs: 30_000, expired: false });
  });

  it('ignora resumedAt mesmo se vier preenchido', () => {
    const r = examClock(
      { status: 'paused', elapsedMs: 30_000, resumedAt: T0, timeLimitS: 60 },
      at(10 * 3600_000),
    );
    expect(r).toEqual({ elapsedMs: 30_000, remainingMs: 30_000, expired: false });
  });

  it('pausa dentro da carência não expira com o tempo passando', () => {
    const r = examClock(
      { status: 'paused', elapsedMs: 62_000, resumedAt: null, timeLimitS: 60 },
      at(10 * 3600_000),
    );
    expect(r).toEqual({ elapsedMs: 62_000, remainingMs: 0, expired: false });
  });

  it('pausa → retomada: o trecho novo soma a partir do resumedAt novo', () => {
    // 20 s no 1º trecho; pausa longa; retoma em T0+1h; consulta 10 s depois → 30 s.
    const resumed = at(3600_000);
    const r = examClock(
      { status: 'in_progress', elapsedMs: 20_000, resumedAt: resumed, timeLimitS: 60 },
      new Date(resumed.getTime() + 10_000),
    );
    expect(r).toEqual({ elapsedMs: 30_000, remainingMs: 30_000, expired: false });
  });

  it('pausado sem limite → remainingMs null', () => {
    const r = examClock({ status: 'paused', elapsedMs: 5_000, resumedAt: null, timeLimitS: null }, T0);
    expect(r).toEqual({ elapsedMs: 5_000, remainingMs: null, expired: false });
  });
});

describe('examClock — terminais', () => {
  it.each(['finished', 'abandoned'] as const)(
    '%s: elapsed = elapsedMs gravado e nunca expirado, mesmo muito além do limite',
    (status) => {
      const r = examClock({ status, elapsedMs: 999_000, resumedAt: null, timeLimitS: 60 }, at(10 * 3600_000));
      expect(r.elapsedMs).toBe(999_000);
      expect(r.expired).toBe(false);
      expect(r.remainingMs).toBe(0);
    },
  );

  it.each(['finished', 'abandoned'] as const)('%s: não soma tempo mesmo com resumedAt preenchido', (status) => {
    const r = examClock({ status, elapsedMs: 10_000, resumedAt: T0, timeLimitS: 60 }, at(3600_000));
    expect(r.elapsedMs).toBe(10_000);
    expect(r.expired).toBe(false);
    expect(r.remainingMs).toBe(50_000);
  });

  it('finished sem limite → remainingMs null', () => {
    const r = examClock({ status: 'finished', elapsedMs: 10_000, resumedAt: null, timeLimitS: null }, T0);
    expect(r).toEqual({ elapsedMs: 10_000, remainingMs: null, expired: false });
  });
});
