import { describe, expect, it } from 'vitest';
import { localDayKey, localDayRangeUtc } from './day.js';

const HOUR_MS = 3_600_000;
const SP = 'America/Sao_Paulo';
const NY = 'America/New_York';

const utc = (iso: string): Date => new Date(iso);

function range(dayKey: string, tz: string): { start: string; end: string; hours: number } {
  const { start, end } = localDayRangeUtc(dayKey, tz);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    hours: (end.getTime() - start.getTime()) / HOUR_MS,
  };
}

describe('localDayKey (ADR 0002 §Fuso)', () => {
  it('America/Sao_Paulo: vira o dia às 03:00Z', () => {
    expect(localDayKey(utc('2026-11-30T02:59:59Z'), SP)).toBe('2026-11-29');
    expect(localDayKey(utc('2026-11-30T02:59:59.999Z'), SP)).toBe('2026-11-29');
    expect(localDayKey(utc('2026-11-30T03:00:00Z'), SP)).toBe('2026-11-30');
  });

  it('virada de ano no fuso local, não em UTC', () => {
    expect(localDayKey(utc('2027-01-01T01:00:00Z'), SP)).toBe('2026-12-31');
    expect(localDayKey(utc('2027-01-01T03:00:00Z'), SP)).toBe('2027-01-01');
  });

  it('formata com zero à esquerda (YYYY-MM-DD)', () => {
    expect(localDayKey(utc('2026-01-05T12:00:00Z'), SP)).toBe('2026-01-05');
    expect(localDayKey(utc('2026-01-05T12:00:00Z'), 'UTC')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('UTC', () => {
    expect(localDayKey(utc('2026-11-30T00:00:00Z'), 'UTC')).toBe('2026-11-30');
    expect(localDayKey(utc('2026-11-30T23:59:59.999Z'), 'UTC')).toBe('2026-11-30');
  });

  it('Asia/Kolkata (+05:30)', () => {
    expect(localDayKey(utc('2026-11-29T18:29:59Z'), 'Asia/Kolkata')).toBe('2026-11-29');
    expect(localDayKey(utc('2026-11-29T18:30:00Z'), 'Asia/Kolkata')).toBe('2026-11-30');
  });

  it('Asia/Tokyo (+09:00)', () => {
    expect(localDayKey(utc('2026-11-29T14:59:59Z'), 'Asia/Tokyo')).toBe('2026-11-29');
    expect(localDayKey(utc('2026-11-29T15:00:00Z'), 'Asia/Tokyo')).toBe('2026-11-30');
  });

  it('America/New_York em torno do início do DST (2026-03-08)', () => {
    expect(localDayKey(utc('2026-03-08T04:59:59Z'), NY)).toBe('2026-03-07');
    expect(localDayKey(utc('2026-03-08T05:00:00Z'), NY)).toBe('2026-03-08');
    expect(localDayKey(utc('2026-03-09T03:59:59Z'), NY)).toBe('2026-03-08');
    expect(localDayKey(utc('2026-03-09T04:00:00Z'), NY)).toBe('2026-03-09');
  });

  it('America/New_York em torno do fim do DST (2026-11-01)', () => {
    expect(localDayKey(utc('2026-11-01T03:59:59Z'), NY)).toBe('2026-10-31');
    expect(localDayKey(utc('2026-11-01T04:00:00Z'), NY)).toBe('2026-11-01');
    expect(localDayKey(utc('2026-11-02T04:59:59Z'), NY)).toBe('2026-11-01');
    expect(localDayKey(utc('2026-11-02T05:00:00Z'), NY)).toBe('2026-11-02');
  });
});

describe('localDayRangeUtc (ADR 0002 §Fuso)', () => {
  it('America/Sao_Paulo: 03:00Z até 03:00Z do dia seguinte', () => {
    expect(range('2026-11-30', SP)).toEqual({
      start: '2026-11-30T03:00:00.000Z',
      end: '2026-12-01T03:00:00.000Z',
      hours: 24,
    });
  });

  it('atravessa virada de ano', () => {
    expect(range('2026-12-31', SP)).toEqual({
      start: '2026-12-31T03:00:00.000Z',
      end: '2027-01-01T03:00:00.000Z',
      hours: 24,
    });
  });

  it('29/02 em ano bissexto (2028)', () => {
    expect(range('2028-02-29', SP)).toEqual({
      start: '2028-02-29T03:00:00.000Z',
      end: '2028-03-01T03:00:00.000Z',
      hours: 24,
    });
  });

  it('UTC', () => {
    expect(range('2026-11-30', 'UTC')).toEqual({
      start: '2026-11-30T00:00:00.000Z',
      end: '2026-12-01T00:00:00.000Z',
      hours: 24,
    });
  });

  it('Asia/Kolkata (+05:30)', () => {
    expect(range('2026-11-30', 'Asia/Kolkata')).toEqual({
      start: '2026-11-29T18:30:00.000Z',
      end: '2026-11-30T18:30:00.000Z',
      hours: 24,
    });
  });

  it('Asia/Tokyo (+09:00)', () => {
    expect(range('2026-11-30', 'Asia/Tokyo')).toEqual({
      start: '2026-11-29T15:00:00.000Z',
      end: '2026-11-30T15:00:00.000Z',
      hours: 24,
    });
  });

  it('America/New_York: início do DST tem 23h', () => {
    expect(range('2026-03-08', NY)).toEqual({
      start: '2026-03-08T05:00:00.000Z',
      end: '2026-03-09T04:00:00.000Z',
      hours: 23,
    });
  });

  it('America/New_York: fim do DST tem 25h', () => {
    expect(range('2026-11-01', NY)).toEqual({
      start: '2026-11-01T04:00:00.000Z',
      end: '2026-11-02T05:00:00.000Z',
      hours: 25,
    });
  });

  it('America/New_York: dias comuns antes e depois do DST', () => {
    expect(range('2026-01-15', NY).start).toBe('2026-01-15T05:00:00.000Z');
    expect(range('2026-07-15', NY).start).toBe('2026-07-15T04:00:00.000Z');
  });

  it('devolve instâncias de Date', () => {
    const r = localDayRangeUtc('2026-11-30', SP);
    expect(r.start).toBeInstanceOf(Date);
    expect(r.end).toBeInstanceOf(Date);
  });
});

describe('coerência entre localDayKey e localDayRangeUtc', () => {
  const zones = [SP, NY, 'UTC', 'Asia/Kolkata', 'Asia/Tokyo', 'Europe/London', 'Australia/Sydney'];
  // Janelas que cobrem viradas de DST (NY, Londres, Sydney), ano e 29/02.
  const windows: Array<[string, number]> = [
    ['2026-03-07T00:00:00Z', 72],
    ['2026-03-28T00:00:00Z', 72],
    ['2026-04-04T00:00:00Z', 72],
    ['2026-10-03T00:00:00Z', 72],
    ['2026-10-24T00:00:00Z', 72],
    ['2026-10-31T00:00:00Z', 72],
    ['2026-12-30T12:00:00Z', 72],
    ['2028-02-28T00:00:00Z', 72],
  ];
  const STEP_MS = 37 * 60_000; // passo ímpar para não cair sempre em hora cheia

  for (const tz of zones) {
    it(`${tz}: start ≤ d < end, start pertence ao dia e end ao dia seguinte`, () => {
      for (const [from, hours] of windows) {
        const t0 = new Date(from).getTime();
        for (let t = t0; t < t0 + hours * HOUR_MS; t += STEP_MS) {
          const d = new Date(t);
          const key = localDayKey(d, tz);
          const { start, end } = localDayRangeUtc(key, tz);
          const ctx = `${tz} ${d.toISOString()} -> ${key} [${start.toISOString()}, ${end.toISOString()})`;

          expect(start.getTime(), ctx).toBeLessThanOrEqual(t);
          expect(t, ctx).toBeLessThan(end.getTime());
          expect(localDayKey(start, tz), ctx).toBe(key);
          expect(localDayKey(new Date(start.getTime() - 1), tz), ctx).not.toBe(key);
          expect(localDayKey(new Date(end.getTime() - 1), tz), ctx).toBe(key);
          expect(localDayKey(end, tz), ctx).not.toBe(key);
          const hoursInDay = (end.getTime() - start.getTime()) / HOUR_MS;
          expect([23, 24, 25], ctx).toContain(hoursInDay);
        }
      }
    });
  }
});
