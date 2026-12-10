import { describe, expect, it } from 'vitest';
import type { QuestionSummary } from '@cortex/shared';
import { inScope, pickExercises, pickForTraining, tagLabel } from './exerciseSet';

const q = (id: string, attempts: number, correct: number) =>
  ({ id, stats: { attempts, correct, lastAttemptAt: null } }) as QuestionSummary;

describe('inScope', () => {
  it('separa novas, com erro e todas', () => {
    expect(inScope(q('a', 0, 0), 'unanswered')).toBe(true);
    expect(inScope(q('a', 2, 2), 'unanswered')).toBe(false);
    expect(inScope(q('a', 2, 1), 'missed')).toBe(true);
    expect(inScope(q('a', 2, 2), 'missed')).toBe(false);
    expect(inScope(q('a', 0, 0), 'missed')).toBe(false);
    expect(inScope(q('a', 5, 5), 'all')).toBe(true);
  });
});

describe('pickExercises', () => {
  const items = [q('a', 0, 0), q('b', 3, 1), q('c', 2, 2), q('d', 0, 0)];
  it('respeita o escopo e a quantidade, sem repetir', () => {
    expect(pickExercises(items, 'unanswered', 10, () => 0).sort()).toEqual(['a', 'd']);
    expect(pickExercises(items, 'all', 2)).toHaveLength(2);
    expect(new Set(pickExercises(items, 'all', 10)).size).toBe(4);
  });
  it('vazio quando nada casa', () => {
    expect(pickExercises([q('x', 1, 1)], 'missed', 5)).toEqual([]);
  });
});

describe('tagLabel', () => {
  it('mostra o último trecho de tags hierárquicas', () => {
    expect(tagLabel('aws|iam|scp|organizations')).toBe('organizations');
    expect(tagLabel('simples')).toBe('simples');
  });
});

describe('pickForTraining', () => {
  const mk = (id: string, attempts: number, correct: number, topicId: string | null) =>
    ({ id, topicId, stats: { attempts, correct, lastAttemptAt: null } }) as QuestionSummary;
  const items = [mk('muitos-erros', 5, 1, 'T1'), mk('um-erro', 2, 1, 'T2'), mk('acertou', 4, 4, 'T1'), mk('nova', 0, 0, 'T3')];

  it('põe primeiro o que mais errou e deixa de fora o que só acertou', () => {
    const ids = pickForTraining(items, new Set(), 10, () => 0);
    expect(ids[0]).toBe('muitos-erros');
    expect(ids).toContain('um-erro');
    expect(ids).not.toContain('acertou');
  });

  it('tema fraco sobe na fila', () => {
    const ids = pickForTraining([mk('a', 2, 1, 'T1'), mk('b', 2, 1, 'T2')], new Set(['T2']), 10, () => 0);
    expect(ids[0]).toBe('b');
  });

  it('alterna entre temas e respeita o tamanho', () => {
    const many = [mk('a1', 3, 0, 'A'), mk('a2', 3, 0, 'A'), mk('b1', 3, 0, 'B'), mk('b2', 3, 0, 'B')];
    const ids = pickForTraining(many, new Set(), 3, () => 0);
    expect(ids).toHaveLength(3);
    expect(new Set(ids.slice(0, 2).map((i) => i[0])).size).toBe(2);
  });

  it('sem nada a treinar devolve lista vazia', () => {
    expect(pickForTraining([mk('ok', 3, 3, 'A')], new Set(), 5, () => 0)).toEqual([]);
  });
});
