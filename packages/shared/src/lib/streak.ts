function prevDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

export function computeStreak(daysDesc: string[], today: string): number {
  const days = new Set(daysDesc);
  let cursor = days.has(today) ? today : prevDay(today);
  let count = 0;
  while (days.has(cursor)) {
    count++;
    cursor = prevDay(cursor);
  }
  return count;
}
