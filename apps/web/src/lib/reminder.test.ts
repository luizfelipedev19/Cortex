import { describe, expect, it } from 'vitest';
import { minutesOf, reminderMessage, shouldRemind } from './reminder';
import type { ReminderInput } from './reminder';

const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m);
const base: ReminderInput = {
  enabled: true,
  time: '19:00',
  now: at(20),
  studiedMs: 0,
  pendingCards: 0,
  pendingPlanTasks: 0,
  dismissedDay: null,
  today: '2026-12-08',
};

describe('minutesOf', () => {
  it('converte HH:MM e rejeita formatos inválidos', () => {
    expect(minutesOf('19:30')).toBe(19 * 60 + 30);
    expect(minutesOf('00:00')).toBe(0);
    for (const bad of ['7:30', '24:00', '19:60', 'x', '']) expect(minutesOf(bad)).toBeNull();
  });
});

describe('shouldRemind', () => {
  it('lembra depois do horário quando nada foi estudado', () => {
    expect(shouldRemind(base)).toBe(true);
  });

  it('não lembra antes do horário nem desligado', () => {
    expect(shouldRemind({ ...base, now: at(18, 59) })).toBe(false);
    expect(shouldRemind({ ...base, now: at(19, 0) })).toBe(true);
    expect(shouldRemind({ ...base, enabled: false })).toBe(false);
  });

  it('não lembra se já estudou e não resta nada', () => {
    expect(shouldRemind({ ...base, studiedMs: 600_000 })).toBe(false);
  });

  it('lembra mesmo tendo estudado se ainda há cards ou tarefas pendentes', () => {
    expect(shouldRemind({ ...base, studiedMs: 600_000, pendingCards: 3 })).toBe(true);
    expect(shouldRemind({ ...base, studiedMs: 600_000, pendingPlanTasks: 1 })).toBe(true);
  });

  it('respeita o aviso dispensado hoje, mas não o de ontem', () => {
    expect(shouldRemind({ ...base, dismissedDay: '2026-12-08' })).toBe(false);
    expect(shouldRemind({ ...base, dismissedDay: '2026-12-07' })).toBe(true);
  });

  it('horário inválido nunca lembra', () => {
    expect(shouldRemind({ ...base, time: 'noite' })).toBe(false);
  });
});

describe('reminderMessage', () => {
  it('descreve o que falta', () => {
    expect(reminderMessage({ studiedMs: 0, pendingCards: 1, pendingPlanTasks: 2 })).toBe(
      'Hoje ainda falta: 1 card para revisar e 2 tarefas do cronograma.',
    );
  });
  it('sem pendências: convite genérico', () => {
    expect(reminderMessage({ studiedMs: 0, pendingCards: 0, pendingPlanTasks: 0 })).toContain('ainda não estudou');
  });
});
