function wallParts(d: Date, tz: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(d)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export function localDayKey(d: Date, tz: string): string {
  const p = wallParts(d, tz);
  return `${pad(p.year ?? 0, 4)}-${pad(p.month ?? 0)}-${pad(p.day ?? 0)}`;
}

// Offset (ms) do fuso em relação a UTC no instante dado.
function offsetMs(ms: number, tz: string): number {
  const p = wallParts(new Date(ms), tz);
  const asUtc = Date.UTC(
    p.year ?? 0,
    (p.month ?? 1) - 1,
    p.day ?? 1,
    p.hour ?? 0,
    p.minute ?? 0,
    p.second ?? 0,
  );
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// Instante UTC em que o relógio local marca 00:00 de (y, m, d).
// O offset é corrigido duas vezes para acertar a fronteira de horário de verão.
function localMidnightUtc(y: number, m: number, d: number, tz: string): Date {
  const wall = Date.UTC(y, m - 1, d);
  let t = wall - offsetMs(wall, tz);
  t = wall - offsetMs(t, tz);
  return new Date(t);
}

export function localDayRangeUtc(dayKey: string, tz: string): { start: Date; end: Date } {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return {
    start: localMidnightUtc(y, m, d, tz),
    end: localMidnightUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), tz),
  };
}
