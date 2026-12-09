import { describe, expect, it } from 'vitest';
import { buildStudyPlan } from './study-plan.js';
import type { PlanInput, PlanTopicInput } from './study-plan.js';

const topic = (id: string, over: Partial<PlanTopicInput> = {}): PlanTopicInput => ({
  id,
  name: `Tema ${id}`,
  weight: 10,
  status: 'not_started',
  weak: false,
  ...over,
});

const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  today: '2026-01-01',
  examDate: '2026-01-31',
  dailyMinutes: 60,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  topics: [topic('a'), topic('b'), topic('c')],
  questionCount: 100,
  ...over,
});

const minutesBy = (items: { topicId: string | null; minutes: number }[]) => {
  const m = new Map<string, number>();
  for (const i of items) if (i.topicId) m.set(i.topicId, (m.get(i.topicId) ?? 0) + i.minutes);
  return m;
};

describe('buildStudyPlan', () => {
  it('prova no passado, hoje ou sem dias de estudo: plano vazio', () => {
    expect(buildStudyPlan(base({ examDate: '2026-01-01' })).items).toEqual([]);
    expect(buildStudyPlan(base({ examDate: '2025-12-01' })).items).toEqual([]);
    expect(buildStudyPlan(base({ weekdays: [] })).items).toEqual([]);
    expect(buildStudyPlan(base({ dailyMinutes: 10 })).items).toEqual([]);
  });

  it('é determinístico', () => {
    expect(buildStudyPlan(base())).toEqual(buildStudyPlan(base()));
  });

  it('nunca passa de dailyMinutes por dia (exceto simulado) nem repete tema no dia', () => {
    const { items } = buildStudyPlan(base());
    const byDay = new Map<string, typeof items>();
    for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
    for (const [, list] of byDay) {
      const study = list.filter((i) => i.kind !== 'mock');
      expect(study.reduce((n, i) => n + i.minutes, 0)).toBeLessThanOrEqual(60);
      const ids = study.map((i) => i.topicId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('só agenda entre hoje e a véspera da prova', () => {
    const { items } = buildStudyPlan(base());
    expect(items.every((i) => i.date >= '2026-01-01' && i.date < '2026-01-31')).toBe(true);
  });

  it('dá mais tempo a tema pesado e a tema fraco', () => {
    const { items } = buildStudyPlan(
      base({
        topics: [
          topic('leve', { weight: 5 }),
          topic('pesado', { weight: 40 }),
          topic('fraco', { weight: 5, weak: true }),
          topic('dominado', { weight: 5, status: 'mastered' }),
        ],
      }),
    );
    const m = minutesBy(items.filter((i) => i.kind !== 'mock'));
    expect(m.get('pesado')!).toBeGreaterThan(m.get('leve')!);
    expect(m.get('fraco')!).toBeGreaterThan(m.get('leve')!);
    expect(m.get('leve')!).toBeGreaterThan(m.get('dominado') ?? 0);
  });

  it('marca simulado 3 dias antes da prova e a cada 7 dias', () => {
    const mocks = buildStudyPlan(base()).items.filter((i) => i.kind === 'mock').map((i) => i.date);
    expect(mocks).toEqual(['2026-01-07', '2026-01-14', '2026-01-21', '2026-01-28']);
  });

  it('sem simulados em prazos curtos (< 7 dias)', () => {
    const { items } = buildStudyPlan(base({ examDate: '2026-01-05' }));
    expect(items.some((i) => i.kind === 'mock')).toBe(false);
  });

  it('respeita os dias da semana escolhidos', () => {
    const { items } = buildStudyPlan(base({ weekdays: [1, 3] }));
    for (const i of items) expect([1, 3]).toContain(new Date(`${i.date}T00:00:00Z`).getUTCDay());
  });

  it('fase final só tem revisão', () => {
    const { items } = buildStudyPlan(base());
    const last = items.filter((i) => i.date >= '2026-01-29');
    expect(last.length).toBeGreaterThan(0);
    expect(last.every((i) => i.kind === 'review')).toBe(true);
  });

  it('conta temas que não couberam', () => {
    const many = Array.from({ length: 40 }, (_, i) => topic(`t${i}`));
    const r = buildStudyPlan(base({ examDate: '2026-01-04', topics: many }));
    expect(r.skippedTopics).toBeGreaterThan(0);
  });

  it('sem temas: só simulados', () => {
    const { items } = buildStudyPlan(base({ topics: [] }));
    expect(items.every((i) => i.kind === 'mock')).toBe(true);
  });

  it('prova distante: simulados só nas últimas 8 semanas', () => {
    const { items } = buildStudyPlan(base({ examDate: '2026-09-01' }));
    const mocks = items.filter((i) => i.kind === 'mock').map((i) => i.date);
    expect(mocks.length).toBeGreaterThan(0);
    expect(mocks.every((d) => d >= '2026-07-06')).toBe(true);
    expect(mocks.length).toBeLessThanOrEqual(9);
  });

  it('sem questões suficientes: nenhum simulado e needsQuestions', () => {
    const r = buildStudyPlan(base({ questionCount: 3 }));
    expect(r.items.some((i) => i.kind === 'mock')).toBe(false);
    expect(r.needsQuestions).toBe(true);
    expect(buildStudyPlan(base()).needsQuestions).toBe(false);
  });

  it('prazo curto sem questões não pede questões (não haveria simulado mesmo)', () => {
    expect(buildStudyPlan(base({ examDate: '2026-01-05', questionCount: 0 })).needsQuestions).toBe(false);
  });
});
