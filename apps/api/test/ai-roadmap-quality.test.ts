import { describe, expect, it } from 'vitest';
import type { Roadmap } from '@cortex/shared';
import { countVague, fitBudget, isVagueTopic, mergeRoadmaps, realismNote, splitThemes, themeLabel, totalMinutes } from '../src/modules/ai/roadmap-quality.js';

const road = (...mins: number[]): Roadmap => ({
  title: 'R',
  stages: [{ title: 'E', subjects: [{ name: 'S', topics: mins.map((m, i) => ({ name: `T${i}`, minutes: m })) }] }],
});

describe('fitBudget', () => {
  it('não mexe quando a soma está dentro de ±20% do orçamento', () => {
    const r = road(60, 60, 60);
    expect(fitBudget(r, 200)).toEqual({ roadmap: r, scaled: false });
    expect(fitBudget(r, 150).scaled).toBe(false);
  });

  it('reduz proporcionalmente quando passa do orçamento', () => {
    const { roadmap, scaled } = fitBudget(road(120, 120, 120), 180);
    expect(scaled).toBe(true);
    expect(roadmap.stages[0]!.subjects[0]!.topics.map((t) => t.minutes)).toEqual([60, 60, 60]);
    expect(totalMinutes(roadmap)).toBe(180);
  });

  it('aumenta quando sobra muito tempo, com piso e teto por tópico', () => {
    const up = fitBudget(road(30, 30), 240).roadmap.stages[0]!.subjects[0]!.topics.map((t) => t.minutes);
    expect(up).toEqual([120, 120]);
    const capped = fitBudget(road(100), 100_000).roadmap.stages[0]!.subjects[0]!.topics[0]!.minutes;
    expect(capped).toBeLessThanOrEqual(600);
    const floored = fitBudget(road(200, 200), 30).roadmap.stages[0]!.subjects[0]!.topics.every((t) => t.minutes >= 15);
    expect(floored).toBe(true);
  });

  it('entradas vazias ou inválidas não mudam nada', () => {
    const r = road(60);
    expect(fitBudget(r, 0).scaled).toBe(false);
  });
});

describe('tópicos vagos', () => {
  it('reconhece nomes genéricos e aceita os específicos', () => {
    for (const n of ['Introdução', 'Introdução ao Linux', 'Conceitos', 'Fundamentos', 'Revisão geral', 'Conclusão']) expect(isVagueTopic(n)).toBe(true);
    for (const n of ['Permissões de arquivo e chmod', 'Pipes e redirecionamento no shell', 'Projeto: script de backup']) expect(isVagueTopic(n)).toBe(false);
  });
  it('conta os vagos de um roadmap', () => {
    const r = road(30, 30);
    r.stages[0]!.subjects[0]!.topics[0]!.name = 'Introdução';
    expect(countVague(r)).toBe(1);
  });
});

describe('vários temas', () => {
  it('divide por linha (2 a 8) e agrupa o excedente', () => {
    expect(splitThemes('Linux')).toEqual(['Linux']);
    expect(splitThemes('Linux, PHP')).toEqual(['Linux, PHP']);
    expect(splitThemes('A\n\nB\r\nC')).toEqual(['A', 'B', 'C']);
    const many = splitThemes(Array.from({ length: 10 }, (_, i) => String(i + 1)).join('\n'));
    expect(many).toHaveLength(8);
    expect(many[7]).toBe('8; 9; 10');
  });
  it('rótulo curto do tema', () => {
    expect(themeLabel('Banco de dados nível pleno (PostgreSQL e MySQL): modelagem')).toBe('Banco de dados nível pleno');
  });
  it('mescla na ordem e prefixa a etapa com o tema, sem duplicar', () => {
    const a = road(60);
    a.stages[0]!.title = 'Índices';
    const b = road(60);
    b.stages[0]!.title = 'Inglês básico';
    const m = mergeRoadmaps('R', [{ label: 'Banco', roadmap: a }, { label: 'Inglês', roadmap: b }]);
    expect(m.stages.map((s) => s.title)).toEqual(['Banco: Índices', 'Inglês básico']);
  });
  it('avisa quando as horas são poucas para o escopo', () => {
    expect(realismNote(47 * 60, 6, 'intermediate')).toContain('pouco');
    expect(realismNote(200 * 60, 4, 'intermediate')).toBeNull();
  });
});
