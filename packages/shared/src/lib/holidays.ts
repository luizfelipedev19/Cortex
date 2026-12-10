/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em milissegundos UTC. */
function easter(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

const DAY_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Feriados nacionais do Brasil (fixos e móveis) de um ano, como AAAA-MM-DD. Não inclui feriados estaduais/municipais. */
export function brazilHolidays(year: number): string[] {
  const p = (mmdd: string) => `${year}-${mmdd}`;
  const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'].map(p);
  // Consciência Negra virou feriado nacional em 2024.
  if (year >= 2024) fixed.push(p('11-20'));
  const e = easter(year);
  const moving = [-48, -47, -2, 60].map((n) => iso(e + n * DAY_MS)); // Carnaval (seg e ter), Sexta-feira Santa, Corpus Christi
  return [...fixed, ...moving].sort();
}

/** Feriados dos anos que o intervalo [início, início + dias] toca. */
export function holidaySet(startDate: string, days = 800): Set<string> {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const y0 = new Date(start).getUTCFullYear();
  const y1 = new Date(start + days * DAY_MS).getUTCFullYear();
  const out = new Set<string>();
  for (let y = y0; y <= y1; y++) for (const d of brazilHolidays(y)) out.add(d);
  return out;
}
