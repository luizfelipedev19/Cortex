import { describe, expect, it } from 'vitest';
import type { PlanItem } from '@cortex/shared';
import { buildSessionSteps, nextStep, requiredDone } from './session';

const item = (kind: PlanItem['kind'], done = false): PlanItem => ({
  id: crypto.randomUUID(),
  trackId: '11111111-1111-4111-8111-111111111111',
  date: '2026-12-08',
  kind,
  topicId: null,
  title: 'x',
  minutes: 30,
  doneAt: done ? '2026-12-08T10:00:00.000Z' : null,
});

const base = { pendingCards: 0, planItems: [], weakTopic: null, studiedMs: 0 };

describe('buildSessionSteps', () => {
  it('sem nada pendente: só cards (feito) e registro de tempo (opcional)', () => {
    const steps = buildSessionSteps(base);
    expect(steps.map((s) => s.id)).toEqual(['cards', 'time']);
    expect(requiredDone(steps)).toBe(true);
    expect(nextStep(steps)?.id).toBe('time');
  });

  it('ordem: cronograma, cards, questões, simulado, tempo', () => {
    const steps = buildSessionSteps({
      pendingCards: 12,
      planItems: [item('study'), item('mock')],
      weakTopic: { id: 't1', name: 'IAM' },
      studiedMs: 0,
    });
    expect(steps.map((s) => s.id)).toEqual(['plan', 'cards', 'questions', 'mock', 'time']);
    expect(steps.find((s) => s.id === 'cards')?.title).toBe('Revisar 12 cards');
    expect(steps.find((s) => s.id === 'questions')?.to).toBe('/questions?topicId=t1');
  });

  it('a próxima etapa é a primeira obrigatória pendente', () => {
    const steps = buildSessionSteps({
      pendingCards: 3,
      planItems: [item('study', true)],
      weakTopic: null,
      studiedMs: 0,
    });
    expect(steps[0]!.done).toBe(true);
    expect(nextStep(steps)?.id).toBe('cards');
    expect(requiredDone(steps)).toBe(false);
  });

  it('plural e singular de cards', () => {
    expect(buildSessionSteps({ ...base, pendingCards: 1 })[0]!.title).toBe('Revisar 1 card');
  });

  it('simulado do dia aponta para a trilha e conta como obrigatório', () => {
    const steps = buildSessionSteps({ ...base, planItems: [item('mock')] });
    const mock = steps.find((s) => s.id === 'mock')!;
    expect(mock.to).toContain('/exams/new?trackId=');
    expect(mock.optional).toBe(false);
    expect(requiredDone(steps)).toBe(false);
  });

  it('tempo registrado marca a etapa como feita', () => {
    expect(buildSessionSteps({ ...base, studiedMs: 60_000 }).at(-1)!.done).toBe(true);
  });
});
