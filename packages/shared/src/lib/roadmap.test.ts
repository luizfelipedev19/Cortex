import { describe, expect, it } from 'vitest';
import { scheduleRoadmap } from './roadmap.js';
import type { RoadmapStageLike } from './roadmap.js';

const stage = (title: string, ...topics: [string, number][]): RoadmapStageLike => ({
  title,
  subjects: [{ name: 'S', topics: topics.map(([name, minutes]) => ({ name, minutes })) }],
});

// 2030-01-07 é uma segunda-feira.
const base = { startDate: '2030-01-07', dailyMinutes: 60, weekdays: [1, 2, 3, 4, 5] };

describe('scheduleRoadmap', () => {
  it('distribui na ordem, respeitando o limite diário', () => {
    const r = scheduleRoadmap({ ...base, stages: [stage('E1', ['A', 30], ['B', 30], ['C', 60])] });
    const study = r.items.filter((i) => i.kind === 'study');
    expect(study.map((i) => [i.date, i.title, i.minutes])).toEqual([
      ['2030-01-07', 'A', 30],
      ['2030-01-07', 'B', 30],
      ['2030-01-08', 'C', 60],
    ]);
    const perDay = new Map<string, number>();
    for (const i of r.items.filter((x) => x.kind !== 'mock')) perDay.set(i.date, (perDay.get(i.date) ?? 0) + i.minutes);
    expect([...perDay.values()].every((m) => m <= 60)).toBe(true);
  });

  it('tópico longo vira partes numeradas', () => {
    const r = scheduleRoadmap({ ...base, stages: [stage('E1', ['Grande', 150])] });
    const study = r.items.filter((i) => i.kind === 'study');
    expect(study.map((i) => i.title)).toEqual(['Grande (parte 1/3)', 'Grande (parte 2/3)', 'Grande (parte 3/3)']);
    expect(study.reduce((n, i) => n + i.minutes, 0)).toBe(150);
  });

  it('só usa os dias escolhidos (sem fim de semana)', () => {
    const r = scheduleRoadmap({ ...base, stages: [stage('E1', ['A', 60], ['B', 60], ['C', 60], ['D', 60], ['E', 60], ['F', 60])] });
    for (const i of r.items) {
      const wd = new Date(`${i.date}T00:00:00Z`).getUTCDay();
      expect(wd >= 1 && wd <= 5).toBe(true);
    }
  });

  it('coloca a prova depois de cada etapa', () => {
    const r = scheduleRoadmap({ ...base, stages: [stage('Base', ['A', 60]), stage('Avançado', ['B', 60])] });
    const kinds = r.items.map((i) => `${i.kind}:${i.title}`);
    expect(kinds.indexOf('mock:Prova da etapa: Base')).toBeGreaterThan(kinds.indexOf('study:A'));
    expect(kinds.indexOf('mock:Prova da etapa: Base')).toBeLessThan(kinds.indexOf('study:B'));
    expect(kinds).toContain('mock:Prova da etapa: Avançado');
  });

  it('inclui revisão no começo da semana seguinte', () => {
    const topics: [string, number][] = Array.from({ length: 8 }, (_, i) => [`T${i}`, 60]);
    const r = scheduleRoadmap({ ...base, stages: [stage('E1', ...topics)] });
    const review = r.items.find((i) => i.kind === 'review');
    expect(review?.date).toBe('2030-01-14'); // segunda seguinte
    expect(review?.title).toContain('T0');
  });

  it('para na data limite e avisa que truncou', () => {
    const topics: [string, number][] = Array.from({ length: 10 }, (_, i) => [`T${i}`, 60]);
    const r = scheduleRoadmap({ ...base, endBy: '2030-01-09', stages: [stage('E1', ...topics)] });
    expect(r.truncated).toBe(true);
    expect(r.endDate! <= '2030-01-09').toBe(true);
  });

  it('entradas inválidas não agendam nada', () => {
    expect(scheduleRoadmap({ ...base, weekdays: [], stages: [stage('E', ['A', 60])] }).items).toEqual([]);
    expect(scheduleRoadmap({ ...base, dailyMinutes: 5, stages: [stage('E', ['A', 60])] }).items).toEqual([]);
  });

  it('termina com a data final e o total de minutos', () => {
    const r = scheduleRoadmap({ ...base, stages: [stage('E1', ['A', 60])] });
    expect(r.endDate).toBe('2030-01-08'); // estudo na segunda, prova na terça
    expect(r.totalMinutes).toBe(60 + 45);
  });
});
