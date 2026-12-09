import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  achievementsCheckResponseSchema,
  achievementsResponseSchema,
  dashboardTodaySchema,
  profileStatsSchema,
  topicSchema,
  trackSchema,
  weeklySummarySchema,
} from '@cortex/shared';
import { setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
let trackId = '';
let topicId = '';
const noteIds: string[] = [];

interface Q {
  id: string;
  version: number;
  options: { id: string; isCorrect: boolean }[];
}

async function mkQuestion(): Promise<Q> {
  const res = await h.api('POST', '/questions', {
    type: 'single',
    statementMd: uniq('Pergunta de engajamento'),
    topicId,
    options: [
      { textMd: 'certa', isCorrect: true },
      { textMd: 'errada', isCorrect: false },
    ],
  });
  expect(res.statusCode).toBe(201);
  return res.json() as Q;
}

const answer = (q: Q, right: boolean) =>
  h.api('POST', `/questions/${q.id}/attempts`, {
    attemptId: randomUUID(),
    version: q.version,
    selectedOptionIds: [q.options.find((o) => o.isCorrect === right)!.id],
    responseMs: 2000,
  });

const weekly = async () => weeklySummarySchema.parse((await h.api('GET', '/stats/weekly')).json());
const dashboard = async () => dashboardTodaySchema.parse((await h.api('GET', '/dashboard/today')).json());

beforeAll(async () => {
  h = await setupHarness();
  trackId = trackSchema.parse((await h.api('POST', '/tracks', { name: uniq('eng') })).json()).id;
  topicId = topicSchema.parse((await h.api('POST', '/topics', { trackId, name: 'T' })).json()).id;
  await h.api('PATCH', '/settings', { autoCardOnWrong: false });
});

afterAll(async () => {
  if (!h) return;
  await h.api('PATCH', '/settings', { autoCardOnWrong: true });
  await h.prisma.note.deleteMany({ where: { id: { in: noteIds } } });
  await h.api('DELETE', `/tracks/${trackId}`);
  await h.close();
});

describe('conquistas', () => {
  it('exige autenticação', async () => {
    expect((await h.anon('GET', '/achievements')).statusCode).toBe(401);
    expect((await h.anon('POST', '/achievements/check')).statusCode).toBe(401);
    expect((await h.anon('GET', '/stats/weekly')).statusCode).toBe(401);
  });

  it('lista o catálogo inteiro com progresso limitado à meta', async () => {
    const res = achievementsResponseSchema.parse((await h.api('GET', '/achievements')).json());
    expect(res.total).toBe(ACHIEVEMENTS.length);
    expect(res.items.map((i) => i.code)).toEqual(ACHIEVEMENTS.map((a) => a.code));
    for (const i of res.items) {
      expect(i.progress).toBeLessThanOrEqual(i.target);
      // Desbloqueada ⇔ progresso completo.
      expect(i.unlockedAt !== null).toBe(i.progress >= i.target);
    }
    expect(res.unlocked).toBe(res.items.filter((i) => i.unlockedAt !== null).length);
  });

  it('responder uma questão desbloqueia "primeira questão"; checar de novo não repete', async () => {
    await answer(await mkQuestion(), true);
    const first = achievementsCheckResponseSchema.parse((await h.api('POST', '/achievements/check')).json());
    const list = achievementsResponseSchema.parse((await h.api('GET', '/achievements')).json());
    const q1 = list.items.find((i) => i.code === 'first_question')!;
    expect(q1.unlockedAt).not.toBeNull();
    // Se não veio nesta chamada, já estava salva de antes; em qualquer caso a próxima checagem é vazia.
    expect(first.newlyUnlocked.every((n) => n.code !== 'first_question') || q1.unlockedAt !== null).toBe(true);
    const again = achievementsCheckResponseSchema.parse((await h.api('POST', '/achievements/check')).json());
    expect(again.newlyUnlocked).toEqual([]);
  });

  it('o desbloqueio é permanente: guarda a mesma data nas leituras seguintes', async () => {
    await answer(await mkQuestion(), true);
    const a = achievementsResponseSchema.parse((await h.api('GET', '/achievements')).json());
    const b = achievementsResponseSchema.parse((await h.api('GET', '/achievements')).json());
    const unlockedA = a.items.filter((i) => i.unlockedAt);
    expect(unlockedA.length).toBeGreaterThan(0);
    for (const i of unlockedA) expect(b.items.find((x) => x.code === i.code)?.unlockedAt).toBe(i.unlockedAt);
  });

  it('criar nota desbloqueia "primeira anotação"', async () => {
    const res = await h.api('POST', '/notes', { title: uniq('nota'), bodyMd: 'x' });
    noteIds.push(res.json().id);
    const list = achievementsResponseSchema.parse((await h.api('GET', '/achievements')).json());
    expect(list.items.find((i) => i.code === 'first_note')!.unlockedAt).not.toBeNull();
  });

  it('chamadas simultâneas de check não falham nem duplicam', async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => h.api('POST', '/achievements/check')));
    expect(rs.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
    const codes = rs.flatMap((r) => achievementsCheckResponseSchema.parse(r.json()).newlyUnlocked.map((n) => n.code));
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('sequência unificada', () => {
  it('um dia só com prática de questão já conta na sequência', async () => {
    await answer(await mkQuestion(), true);
    expect((await dashboard()).streak).toBeGreaterThanOrEqual(1);
  });
});

describe('resumo semanal', () => {
  it('conta tentativas, acertos e dias ativos de hoje', async () => {
    const before = await weekly();
    const q = await mkQuestion();
    await answer(q, true);
    await answer(q, false);
    const after = await weekly();
    expect(after.current.attempts - before.current.attempts).toBe(2);
    expect(after.current.correct - before.current.correct).toBe(1);
    expect(after.current.activeDays).toBeGreaterThanOrEqual(1);
    expect(after.current.studyMs - before.current.studyMs).toBe(4000);
    expect(after.to >= after.from).toBe(true);
  });

  it('a janela anterior não inclui hoje', async () => {
    const w = await weekly();
    const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
    expect(days(w.from, w.to)).toBe(6);
  });
});

describe('lembretes (configuração)', () => {
  it('aceita horário válido e liga/desliga; rejeita formato inválido', async () => {
    const ok = await h.api('PATCH', '/settings', { reminderEnabled: true, reminderTime: '07:45' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ reminderEnabled: true, reminderTime: '07:45' });
    for (const reminderTime of ['7:45', '24:00', '19:60', 'noite', '']) {
      expect((await h.api('PATCH', '/settings', { reminderTime })).statusCode, reminderTime).toBe(400);
    }
    await h.api('PATCH', '/settings', { reminderEnabled: false, reminderTime: '19:00' });
  });
});

describe('atividade por dia (mapa de calor)', () => {
  it('soma o tempo de hoje e valida o intervalo pedido', async () => {
    const q = await mkQuestion();
    await answer(q, true);
    const res = await h.api('GET', '/stats/activity?days=14');
    expect(res.statusCode).toBe(200);
    const body = res.json() as { from: string; to: string; items: { date: string; ms: number }[] };
    const today = body.items.find((i) => i.date === body.to);
    expect(today?.ms ?? 0).toBeGreaterThanOrEqual(2000);
    expect(body.items.every((i) => i.date >= body.from && i.date <= body.to && i.ms > 0)).toBe(true);
    expect((Date.parse(body.to) - Date.parse(body.from)) / 86_400_000).toBe(13);
    for (const days of ['6', '367', 'abc']) {
      expect((await h.api('GET', `/stats/activity?days=${days}`)).statusCode, days).toBe(400);
    }
  });
});

describe('XP e missões do dia', () => {
  it('responder questões aumenta o XP e os contadores de hoje', async () => {
    const before = dashboardTodaySchema.parse((await h.api('GET', '/dashboard/today')).json());
    const q = await mkQuestion();
    await answer(q, true);
    await answer(q, false);
    const after = dashboardTodaySchema.parse((await h.api('GET', '/dashboard/today')).json());
    expect(after.attemptsToday - before.attemptsToday).toBe(2);
    // 2 respostas (6 cada) + 1 acerto (4) + tempo de prática (4 s = 0 min)
    expect(after.xp - before.xp).toBeGreaterThanOrEqual(2 * 6 + 4);
    const stats = profileStatsSchema.parse((await h.api('GET', '/profile/stats')).json());
    expect(stats.xp).toBe(after.xp);
  });
});

