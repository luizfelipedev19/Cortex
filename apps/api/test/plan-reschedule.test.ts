import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const mk = async (u: TestUser, trackId: string, date: string, title: string, minutes = 30) =>
  h.prisma.planItem.create({ data: { userId: u.id, trackId, date: new Date(`${date}T00:00:00.000Z`), kind: 'study', title, minutes } });
const plan = async (u: { api: Harness['api'] }, from: string, to: string) =>
  ((await u.api('GET', `/plan?from=${from}&to=${to}`)).json() as { items: { id: string; date: string; title: string; doneAt: string | null }[] }).items;

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});
afterAll(async () => {
  if (!h) return;
  await h.prisma.planItem.deleteMany({ where: { userId: b.id } });
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('replanejar atrasadas', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/plan/overdue')).statusCode).toBe(401);
    expect((await h.anon('POST', '/plan/reschedule', {})).statusCode).toBe(401);
  });

  it('conta só o que ficou para trás e não foi feito; sem atraso, não move nada', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('atraso') })).json() as { id: string };
    expect((await b.api('GET', '/plan/overdue')).json()).toEqual({ count: 0, minutes: 0 });
    expect((await b.api('POST', '/plan/reschedule', {})).json()).toEqual({ moved: 0, unplaced: 0, endDate: null });

    const a = await mk(b, track.id, day(-5), 'A', 40);
    await mk(b, track.id, day(-3), 'B', 40);
    const done = await mk(b, track.id, day(-4), 'C (feita)', 40);
    await b.api('PATCH', `/plan/${done.id}`, { done: true });
    await mk(b, track.id, day(2), 'Futura', 30);
    expect((await b.api('GET', '/plan/overdue')).json()).toEqual({ count: 2, minutes: 80 });

    const res = (await b.api('POST', '/plan/reschedule', { dailyMinutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6] })).json() as { moved: number; unplaced: number };
    expect(res).toMatchObject({ moved: 2, unplaced: 0 });
    expect((await b.api('GET', '/plan/overdue')).json()).toEqual({ count: 0, minutes: 0 });

    const all = await plan(b, day(-10), day(30));
    const moved = all.filter((i) => i.title === 'A' || i.title === 'B');
    expect(moved.every((i) => i.date >= day(0))).toBe(true);
    // A vem antes de B, e a feita continua onde estava.
    expect(moved.find((i) => i.title === 'A')!.date <= moved.find((i) => i.title === 'B')!.date).toBe(true);
    expect(all.find((i) => i.id === done.id)!.date).toBe(day(-4));
    expect(all.find((i) => i.id === a.id)!.doneAt).toBeNull();
  });

  it('não passa da data da prova: o que não cabe fica atrasado e é contado', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('prova') })).json() as { id: string };
    await b.api('PATCH', `/tracks/${track.id}`, { examDate: day(1) });
    await h.prisma.planItem.deleteMany({ where: { userId: b.id } });
    await mk(b, track.id, day(-3), 'X1', 60);
    await mk(b, track.id, day(-2), 'X2', 60);
    await mk(b, track.id, day(-1), 'X3', 60);
    const res = (await b.api('POST', '/plan/reschedule', { dailyMinutes: 60, weekdays: [0, 1, 2, 3, 4, 5, 6] })).json() as { moved: number; unplaced: number };
    expect(res.moved + res.unplaced).toBe(3);
    expect(res.unplaced).toBeGreaterThanOrEqual(1);
    expect((await b.api('GET', '/plan/overdue')).json()).toMatchObject({ count: res.unplaced });
  });

  it('não mexe nas tarefas de outra conta', async () => {
    const other = (await h.api('GET', '/plan/overdue')).json() as { count: number };
    expect(other.count).toBe(0);
  });
});
