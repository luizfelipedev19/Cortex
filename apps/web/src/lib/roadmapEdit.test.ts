import { describe, expect, it } from 'vitest';
import type { Roadmap } from '@cortex/shared';
import { addTopic, moveStage, moveTopic, removeStage, removeSubject, removeTopic, renameStage, renameSubject, renameTopic, setTopicMinutes, validateRoadmap } from './roadmapEdit';

const base = (): Roadmap => ({
  title: 'R',
  stages: [
    { title: 'E1', subjects: [{ name: 'Linux', topics: [{ name: 'A', minutes: 60 }, { name: 'B', minutes: 90 }] }, { name: 'PHP', topics: [{ name: 'C', minutes: 30 }] }] },
    { title: 'E2', subjects: [{ name: 'Inglês', topics: [{ name: 'D', minutes: 45 }] }] },
  ],
});

describe('edição do roadmap', () => {
  it('renomeia e ajusta minutos sem alterar o original', () => {
    const r = base();
    const n = setTopicMinutes(renameTopic(renameSubject(renameStage(r, 0, 'Base'), 0, 0, 'Shell'), 0, 0, 1, 'B2'), 0, 0, 1, 5000);
    expect(n.stages[0]!.title).toBe('Base');
    expect(n.stages[0]!.subjects[0]!.name).toBe('Shell');
    expect(n.stages[0]!.subjects[0]!.topics[1]).toEqual({ name: 'B2', minutes: 600 });
    expect(r.stages[0]!.title).toBe('E1');
    expect(r.stages[0]!.subjects[0]!.topics[1]!.name).toBe('B');
  });

  it('minutos têm piso e teto', () => {
    expect(setTopicMinutes(base(), 0, 0, 0, 1).stages[0]!.subjects[0]!.topics[0]!.minutes).toBe(15);
    expect(setTopicMinutes(base(), 0, 0, 0, Number.NaN).stages[0]!.subjects[0]!.topics[0]!.minutes).toBe(60);
  });

  it('remover o último tópico leva junto o assunto e a etapa vazios', () => {
    const noPhp = removeTopic(base(), 0, 1, 0);
    expect(noPhp.stages[0]!.subjects.map((s) => s.name)).toEqual(['Linux']);
    const noE2 = removeTopic(base(), 1, 0, 0);
    expect(noE2.stages.map((s) => s.title)).toEqual(['E1']);
    expect(removeSubject(base(), 1, 0).stages).toHaveLength(1);
    expect(removeStage(base(), 0).stages.map((s) => s.title)).toEqual(['E2']);
  });

  it('move tópicos e etapas, e nas pontas não faz nada', () => {
    expect(moveTopic(base(), 0, 0, 0, 1).stages[0]!.subjects[0]!.topics.map((t) => t.name)).toEqual(['B', 'A']);
    const r = base();
    expect(moveTopic(r, 0, 0, 0, -1)).toBe(r);
    expect(moveTopic(r, 0, 0, 1, 1)).toBe(r);
    expect(moveStage(base(), 0, 1).stages.map((s) => s.title)).toEqual(['E2', 'E1']);
    expect(moveStage(r, 1, 1)).toBe(r);
  });

  it('adiciona tópico até o limite', () => {
    let r = base();
    for (let i = 0; i < 20; i++) r = addTopic(r, 1, 0);
    expect(r.stages[1]!.subjects[0]!.topics).toHaveLength(15);
  });

  it('valida nomes vazios', () => {
    expect(validateRoadmap(base())).toBeNull();
    expect(validateRoadmap(renameTopic(base(), 0, 0, 0, '  '))).toMatch(/tópico/);
    expect(validateRoadmap(renameStage(base(), 0, ''))).toMatch(/etapa/);
    expect(validateRoadmap({ title: 'x', stages: [] })).toMatch(/etapa/);
  });
});
