import { describe, expect, it } from 'vitest';
import { brazilHolidays, holidaySet } from './holidays.js';
import { scheduleRoadmap } from './roadmap.js';

describe('feriados nacionais', () => {
  it('calcula os móveis a partir da Páscoa (2026: Páscoa em 5/abr)', () => {
    const h = brazilHolidays(2026);
    expect(h).toContain('2026-02-17'); // Carnaval (terça)
    expect(h).toContain('2026-04-03'); // Sexta-feira Santa
    expect(h).toContain('2026-06-04'); // Corpus Christi
    expect(h).toContain('2026-12-25');
    expect(h).toContain('2026-11-20');
    expect(brazilHolidays(2023)).not.toContain('2023-11-20');
  });
  it('o cronograma pula os feriados', () => {
    const stages = [{ title: 'E', subjects: [{ name: 'S', topics: [{ name: 'T', minutes: 120 }] }] }];
    const base = { stages, startDate: '2026-12-24', dailyMinutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6] };
    expect(scheduleRoadmap(base).items.filter((i) => i.kind === 'study').map((i) => i.date)).toEqual(['2026-12-24', '2026-12-25']);
    const skipped = scheduleRoadmap({ ...base, skipDates: holidaySet('2026-12-24') });
    expect(skipped.items.filter((i) => i.kind === 'study').map((i) => i.date)).toEqual(['2026-12-24', '2026-12-26']);
  });
});
