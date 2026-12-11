import { describe, expect, it } from 'vitest';
import { scheduleRoadmap } from './roadmap.js';
import type { RoadmapStageLike, ScheduleInput } from './roadmap.js';
import { planBudget } from './roadmap-budget.js';

const topic = (name: string, minutes: number) => ({ name, minutes });
const stage = (theme: string, title: string, topics: [string, number][]): RoadmapStageLike => ({
  title,
  theme,
  subjects: [{ name: title, topics: topics.map(([n, m]) => topic(n, m)) }],
});

// Segunda 2026-01-05, estudo de segunda a sexta.
const base: Pick<ScheduleInput, 'startDate' | 'dailyMinutes' | 'weekdays'> = { startDate: '2026-01-05', dailyMinutes: 90, weekdays: [1, 2, 3, 4, 5] };
const study = (r: ReturnType<typeof scheduleRoadmap>) => r.items.filter((i) => i.ref !== null);

describe('bloco diário em paralelo', () => {
  const stages = [
    stage('PHP', 'PHP moderno', [['PHP A', 70], ['PHP B', 70], ['PHP C', 70]]),
    stage('Inglês técnico', 'Inglês', Array.from({ length: 10 }, (_, i): [string, number] => [`Inglês ${i + 1}`, 20])),
  ];

  it('todo dia de estudo tem o bloco de inglês, e o conteúdo principal usa o resto', () => {
    const r = scheduleRoadmap({ ...base, stages, prefs: { lane: { theme: 'Inglês', minutesPerDay: 20 } } });
    const eng = r.items.filter((i) => i.title.startsWith('Inglês'));
    expect(eng).toHaveLength(10);
    expect(new Set(eng.map((i) => i.date)).size).toBe(10); // um por dia
    expect(eng.every((i) => i.minutes === 20)).toBe(true);
    // No dia 1: 20 min de inglês + 70 de PHP = 90
    const day1 = r.items.filter((i) => i.date === '2026-01-05' && i.ref !== null);
    expect(day1.reduce((n, i) => n + i.minutes, 0)).toBe(90);
    expect(day1.map((i) => i.title)).toEqual(expect.arrayContaining(['Inglês 1', 'PHP A']));
  });

  it('sem o bloco, o inglês só começa depois do PHP (sequencial)', () => {
    const r = scheduleRoadmap({ ...base, stages });
    const firstEng = r.items.find((i) => i.title === 'Inglês 1')!;
    expect(firstEng.date > '2026-01-05').toBe(true);
  });

  it('tema do bloco que não existe nas etapas é ignorado', () => {
    const r = scheduleRoadmap({ ...base, stages, prefs: { lane: { theme: 'Cozinha', minutesPerDay: 20 } } });
    expect(r.items.find((i) => i.title === 'Inglês 1')!.date > '2026-01-05').toBe(true);
  });
});

describe('máximo de temas por semana', () => {
  const stages = [
    stage('Arquitetura', 'Arq', [['Arq 1', 60], ['Arq 2', 60]]),
    stage('PHP', 'PHP', [['PHP 1', 60], ['PHP 2', 60]]),
    stage('Node', 'Node', [['Node 1', 60], ['Node 2', 60]]),
  ];

  it('com limite 2, o terceiro tema espera a semana seguinte', () => {
    const r = scheduleRoadmap({ ...base, dailyMinutes: 120, stages, prefs: { maxThemesPerWeek: 2 } });
    const week1 = study(r).filter((i) => i.date <= '2026-01-09');
    const themes = new Set(week1.map((i) => i.title.split(' ')[0]));
    expect(themes.size).toBeLessThanOrEqual(2);
    expect(themes.has('Node')).toBe(false);
    const node = study(r).find((i) => i.title.startsWith('Node'))!;
    expect(node.date >= '2026-01-12').toBe(true);
  });

  it('sem limite, os três temas cabem na mesma semana', () => {
    const r = scheduleRoadmap({ ...base, dailyMinutes: 120, stages });
    const week1 = study(r).filter((i) => i.date <= '2026-01-09');
    expect(new Set(week1.map((i) => i.title.split(' ')[0])).size).toBe(3);
  });
});

describe('semana de revisão', () => {
  const stages = [stage('A', 'Etapa', Array.from({ length: 40 }, (_, i): [string, number] => [`T${i + 1}`, 90]))];

  it('a cada 4 semanas há uma semana sem conteúdo novo, só com revisão e simulado', () => {
    const r = scheduleRoadmap({ ...base, stages, prefs: { reviewEveryWeeks: 4 } });
    const week4 = r.items.filter((i) => i.date >= '2026-01-26' && i.date <= '2026-01-30');
    expect(week4.some((i) => i.ref !== null)).toBe(false);
    expect(week4.map((i) => i.kind)).toEqual(expect.arrayContaining(['review', 'mock']));
    // semanas 1 a 3 têm conteúdo
    expect(study(r).some((i) => i.date >= '2026-01-19' && i.date <= '2026-01-23')).toBe(true);
    // e depois da semana de revisão o conteúdo volta
    expect(study(r).some((i) => i.date >= '2026-02-02')).toBe(true);
  });

  it('o conteúdo todo ainda é agendado (a semana de revisão só empurra o fim)', () => {
    const plain = scheduleRoadmap({ ...base, stages });
    const withReview = scheduleRoadmap({ ...base, stages, prefs: { reviewEveryWeeks: 4 } });
    expect(study(withReview).reduce((n, i) => n + i.minutes, 0)).toBe(study(plain).reduce((n, i) => n + i.minutes, 0));
    expect(withReview.endDate! > plain.endDate!).toBe(true);
  });
});

describe('entregável semanal', () => {
  const stages = [stage('PHP', 'PHP', Array.from({ length: 12 }, (_, i): [string, number] => [`PHP ${i + 1}`, 90]))];

  it('um entregável no último dia de estudo de cada semana com conteúdo', () => {
    const r = scheduleRoadmap({ ...base, stages, prefs: { weeklyDeliverable: true } });
    const del = r.items.filter((i) => i.title.startsWith('Entregável da semana'));
    expect(del.length).toBeGreaterThanOrEqual(2);
    for (const d of del) {
      expect(new Date(`${d.date}T00:00:00Z`).getUTCDay()).toBe(5); // sexta
      expect(d.minutes).toBe(45);
      expect(d.title).toContain('PHP');
    }
    // o dia continua dentro do limite diário
    for (const d of del) {
      const total = r.items.filter((i) => i.date === d.date).reduce((n, i) => n + i.minutes, 0);
      expect(total).toBeLessThanOrEqual(90);
    }
  });

  it('se a sexta for feriado, o entregável vai para o último dia útil da semana', () => {
    const r = scheduleRoadmap({ ...base, stages, prefs: { weeklyDeliverable: true }, skipDates: new Set(['2026-01-09']) });
    const first = r.items.find((i) => i.title.startsWith('Entregável da semana'))!;
    expect(first.date).toBe('2026-01-08');
  });
});

describe('provas de etapa', () => {
  const stages = [stage('A', 'Etapa A', [['A1', 60], ['A2', 60]]), stage('B', 'Etapa B', [['B1', 60]])];
  it('existem sem semanas de revisão e saem quando há semanas de revisão', () => {
    const plain = scheduleRoadmap({ ...base, stages });
    expect(plain.items.filter((i) => i.title.startsWith('Prova da etapa'))).toHaveLength(2);
    const withReview = scheduleRoadmap({ ...base, stages, prefs: { reviewEveryWeeks: 4 } });
    expect(withReview.items.some((i) => i.title.startsWith('Prova da etapa'))).toBe(false);
  });
});

describe('todas as preferências juntas', () => {
  it('respeita o limite diário em todos os dias e termina tudo', () => {
    const stages = [
      stage('Arquitetura', 'Arq', Array.from({ length: 10 }, (_, i): [string, number] => [`Arq ${i + 1}`, 80])),
      stage('PHP', 'PHP', Array.from({ length: 10 }, (_, i): [string, number] => [`PHP ${i + 1}`, 80])),
      stage('Node', 'Node', Array.from({ length: 10 }, (_, i): [string, number] => [`Node ${i + 1}`, 80])),
      stage('Inglês', 'Inglês', Array.from({ length: 40 }, (_, i): [string, number] => [`Inglês ${i + 1}`, 20])),
    ];
    const r = scheduleRoadmap({ ...base, stages, prefs: { lane: { theme: 'Inglês', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true } });
    const perDay = new Map<string, number>();
    for (const i of r.items) perDay.set(i.date, (perDay.get(i.date) ?? 0) + i.minutes);
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(90);
    expect(r.truncated).toBe(false);
    const content = study(r).reduce((n, i) => n + i.minutes, 0);
    expect(content).toBe(30 * 80 + 40 * 20);
  });
});

describe('planBudget', () => {
  it('desconta bloco paralelo, revisões, entregável, provas e semanas de revisão', () => {
    const none = planBudget({ weeks: 16, studyDays: 5, dailyMinutes: 90, mainThemes: 6 });
    const all = planBudget({ weeks: 16, studyDays: 5, dailyMinutes: 90, mainThemes: 6, prefs: { lane: { theme: 'Inglês', minutesPerDay: 20 }, reviewEveryWeeks: 4, weeklyDeliverable: true } });
    expect(none.laneMinutes).toBe(0);
    expect(none.reviewWeeks).toBe(0);
    expect(all.laneMinutesPerDay).toBe(20);
    expect(all.laneMinutes).toBe(20 * 5 * 16);
    expect(all.reviewWeeks).toBe(4);
    expect(all.contentWeeks).toBe(12);
    expect(all.mainMinutes).toBeLessThan(none.mainMinutes);
    // 70 min × 5 dias × 12 semanas − (30 + 45) × 12; sem provas de etapa, porque o simulado das semanas de revisão as substitui
    expect(all.mainMinutes).toBe(70 * 5 * 12 - 75 * 12);
    // sem semanas de revisão, cada tema reserva 2 provas de etapa
    const withMocks = planBudget({ weeks: 16, studyDays: 5, dailyMinutes: 90, mainThemes: 6, prefs: { weeklyDeliverable: true } });
    expect(withMocks.mainMinutes).toBe(90 * 5 * 16 - 75 * 16 - 45 * 2 * 6);
  });
});
