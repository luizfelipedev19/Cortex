import { describe, expect, it } from 'vitest';
import { buildMethod } from './method';

const total = (m: ReturnType<typeof buildMethod>) => m.routine.reduce((n, p) => n + p.minutes, 0);

describe('buildMethod', () => {
  it('a rotina sempre soma o tempo diário', () => {
    for (const minutes of [20, 30, 45, 60, 75, 90, 120, 180]) {
      for (const days of [null, 5, 10, 30, 90]) expect(total(buildMethod({ minutes, daysToExam: days }))).toBe(minutes);
    }
  });

  it('prova perto dá mais peso às questões; sem prova, a ler e anotar', () => {
    const near = buildMethod({ minutes: 60, daysToExam: 7 });
    const none = buildMethod({ minutes: 60, daysToExam: null });
    const q = (m: ReturnType<typeof buildMethod>) => m.routine.find((p) => p.label.startsWith('Resolver'))!.minutes;
    const n = (m: ReturnType<typeof buildMethod>) => m.routine.find((p) => p.label.startsWith('Ler'))!.minutes;
    expect(q(near)).toBeGreaterThan(q(none));
    expect(n(none)).toBeGreaterThan(n(near));
  });

  it('dicas conforme o tempo e a proximidade da prova', () => {
    expect(buildMethod({ minutes: 20, daysToExam: null }).tips[0]).toContain('pouco tempo');
    expect(buildMethod({ minutes: 120, daysToExam: 10 }).tips.join(' ')).toContain('pausa de 10 minutos');
    expect(buildMethod({ minutes: 60, daysToExam: 10 }).tips.join(' ')).toContain('a cada 3 dias');
    expect(buildMethod({ minutes: 60, daysToExam: null }).tips.join(' ')).toContain('meta por semana');
  });
});
