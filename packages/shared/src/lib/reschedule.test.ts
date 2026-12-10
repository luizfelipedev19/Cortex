import { describe, expect, it } from 'vitest';
import { rescheduleOverdue } from './reschedule.js';

const base = { today: '2026-12-09', dailyMinutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6], load: new Map<string, number>() }; // quarta-feira

describe('rescheduleOverdue', () => {
  it('enche os dias a partir de hoje respeitando o limite e a ordem', () => {
    const r = rescheduleOverdue({ ...base, overdue: [{ id: 'a', minutes: 30 }, { id: 'b', minutes: 30 }, { id: 'c', minutes: 30 }] });
    expect(r.moves).toEqual([{ id: 'a', date: '2026-12-09' }, { id: 'b', date: '2026-12-09' }, { id: 'c', date: '2026-12-10' }]);
    expect(r.unplaced).toEqual([]);
  });

  it('considera o que já está agendado', () => {
    const load = new Map([['2026-12-09', 50]]);
    const r = rescheduleOverdue({ ...base, load, overdue: [{ id: 'a', minutes: 30 }] });
    expect(r.moves).toEqual([{ id: 'a', date: '2026-12-10' }]);
  });

  it('pula dias fora da semana de estudo e feriados', () => {
    const r = rescheduleOverdue({
      ...base,
      weekdays: [1, 2, 3, 4, 5],
      today: '2026-12-11', // sexta
      skipDates: new Set(['2026-12-14']),
      overdue: [{ id: 'a', minutes: 60 }, { id: 'b', minutes: 60 }],
    });
    expect(r.moves.map((m) => m.date)).toEqual(['2026-12-11', '2026-12-15']);
  });

  it('um dia vazio aceita tarefa maior que o limite', () => {
    const r = rescheduleOverdue({ ...base, overdue: [{ id: 'a', minutes: 200 }] });
    expect(r.moves).toEqual([{ id: 'a', date: '2026-12-09' }]);
  });

  it('não passa da data limite: o resto fica sem lugar', () => {
    const r = rescheduleOverdue({ ...base, endBy: '2026-12-10', overdue: [{ id: 'a', minutes: 60 }, { id: 'b', minutes: 60 }, { id: 'c', minutes: 60 }] });
    expect(r.moves.map((m) => m.id)).toEqual(['a', 'b']);
    expect(r.unplaced).toEqual(['c']);
  });

  it('sem dias de estudo, nada é movido', () => {
    const r = rescheduleOverdue({ ...base, weekdays: [], overdue: [{ id: 'a', minutes: 30 }] });
    expect(r).toEqual({ moves: [], unplaced: ['a'] });
  });

  it('a ordem original nunca se inverte', () => {
    const load = new Map([['2026-12-09', 40]]);
    const r = rescheduleOverdue({ ...base, load, overdue: [{ id: 'grande', minutes: 50 }, { id: 'pequena', minutes: 10 }] });
    // "grande" não cabe hoje; "pequena" caberia, mas não pode passar na frente.
    expect(r.moves).toEqual([{ id: 'grande', date: '2026-12-10' }, { id: 'pequena', date: '2026-12-10' }]);
  });
});
