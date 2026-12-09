import { describe, expect, it } from 'vitest';
import type { QuestionSummary } from '@cortex/shared';
import { inScope, pickExercises, tagLabel } from './exerciseSet';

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
