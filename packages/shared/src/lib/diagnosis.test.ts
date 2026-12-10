import { describe, expect, it } from 'vitest';
import { diagnose } from './diagnosis.js';
import type { TopicWindow } from './diagnosis.js';

const topic = (name: string, now: [number, number], prev: [number, number]): TopicWindow => ({
  topicId: `id-${name}`,
  name,
  attemptsNow: now[0],
  correctNow: now[1],
  attemptsPrev: prev[0],
  correctPrev: prev[1],
});
const base = { activeDays: 4, overdueTasks: 0 };

describe('diagnose', () => {
  it('aponta o tema fraco com o link para as questões erradas', () => {
    const a = diagnose({ ...base, topics: [topic('Redes', [10, 4], [6, 3])] });
    expect(a[0]).toMatchObject({ tone: 'warn', title: 'Reforce “Redes”', href: '/questions?topicId=id-Redes&situacao=missed' });
    expect(a[0]!.detail).toContain('9 erros em 16 respostas');
  });

  it('ignora tema com pouco volume ou aproveitamento bom', () => {
    expect(diagnose({ ...base, topics: [topic('A', [3, 0], [0, 0]), topic('B', [20, 18], [10, 9])] }).filter((x) => x.tone === 'warn')).toEqual([]);
  });

  it('só os 2 piores temas entram', () => {
    const a = diagnose({ ...base, topics: [topic('A', [10, 2], [0, 0]), topic('B', [10, 3], [0, 0]), topic('C', [10, 4], [0, 0])] });
    expect(a.filter((x) => x.id.startsWith('weak:')).map((x) => x.title)).toEqual(['Reforce “A”', 'Reforce “B”']);
  });

  it('reconhece melhora de 15 pontos ou mais', () => {
    const a = diagnose({ ...base, topics: [topic('SQL', [10, 9], [10, 5])] });
    expect(a.find((x) => x.tone === 'ok')).toMatchObject({ title: 'Você melhorou em “SQL”' });
  });

  it('avisa de atraso e de pouca constância; elogia constância alta', () => {
    expect(diagnose({ topics: [], activeDays: 1, overdueTasks: 3 }).map((x) => x.id)).toEqual(['overdue', 'consistency']);
    expect(diagnose({ topics: [], activeDays: 0, overdueTasks: 0 })[0]!.title).toBe('Sem estudo nesta semana');
    expect(diagnose({ topics: [topic('X', [10, 9], [10, 9])], activeDays: 7, overdueTasks: 0 }).some((x) => x.tone === 'ok' && x.id === 'consistency')).toBe(true);
  });

  it('sem dados pede para responder questões; no máximo 4 ações, alertas primeiro', () => {
    expect(diagnose({ topics: [], activeDays: 4, overdueTasks: 0 })[0]).toMatchObject({ id: 'no-data', href: '/exercises' });
    const many = diagnose({ topics: [topic('A', [10, 2], [0, 0]), topic('B', [10, 2], [0, 0]), topic('C', [10, 9], [10, 5])], activeDays: 1, overdueTasks: 2 });
    expect(many).toHaveLength(4);
    expect(many[0]!.tone).toBe('warn');
  });
});
