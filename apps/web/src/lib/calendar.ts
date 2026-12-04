const pad = (n: number) => String(n).padStart(2, '0');

/** Chave AAAA-MM-DD do dia local do navegador. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const keyOfUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Grade do mês com semanas completas (domingo a sábado): 35 ou 42 dias, com os dias vizinhos. */
export function monthGrid(year: number, month: number): string[] {
  const first = Date.UTC(year, month, 1);
  const lead = new Date(first).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const total = Math.ceil((lead + daysInMonth) / 7) * 7;
  return Array.from({ length: total }, (_, i) => keyOfUtc(first + (i - lead) * 86_400_000));
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const monthLabel = (year: number, month: number): string =>
  monthFmt.format(new Date(Date.UTC(year, month, 1)));

const dayFmt = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
export const dayLabel = (key: string): string => dayFmt.format(new Date(`${key}T00:00:00Z`));

export const formatMinutes = (min: number): string =>
  min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
