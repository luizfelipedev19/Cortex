import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

// O servidor usa o dia local da conta (padrão America/Sao_Paulo): o teste usa o mesmo, senão erra perto da meia-noite UTC.
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * 86_400_000));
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

describe('apagar cronograma', () => {
  it('exige login', async () => {
    expect((await h.anon('DELETE', '/plan/overdue')).statusCode).toBe(401);
    expect((await h.anon('DELETE', '/plan/9f0b3a8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b')).statusCode).toBe(401);
  });

  it('apaga uma tarefa avulsa; id desconhecido ou de outra conta dá 404', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('del') })).json() as { id: string };
    const one = await mk(b, track.id, day(3), 'Avulsa');
    const keep = await mk(b, track.id, day(3), 'Fica');
    expect((await b.api('DELETE', `/plan/${one.id}`)).statusCode).toBe(204);
    expect((await b.api('DELETE', `/plan/${one.id}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', `/plan/${keep.id}`)).statusCode).toBe(404);
    expect((await plan(b, day(0), day(10))).some((i) => i.id === keep.id)).toBe(true);
  });

  it('escopos: pendentes daqui para frente, só atrasadas, ou tudo (inclusive o feito)', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('escopos') })).json() as { id: string };
    const other = (await b.api('POST', '/tracks', { name: uniq('outra') })).json() as { id: string };
    const seed = async () => {
      await h.prisma.planItem.deleteMany({ where: { userId: b.id } });
      await mk(b, track.id, day(-2), 'atrasada');
      const done = await mk(b, track.id, day(-1), 'feita');
      await b.api('PATCH', `/plan/${done.id}`, { done: true });
      await mk(b, track.id, day(2), 'futura');
      await mk(b, other.id, day(-2), 'outra-trilha');
    };
    const titles = async () => (await plan(b, day(-10), day(10))).map((i) => i.title).sort();

    await seed();
    expect((await b.api('DELETE', `/tracks/${track.id}/plan`)).statusCode).toBe(204); // padrão: pending
    expect(await titles()).toEqual(['atrasada', 'feita', 'outra-trilha']);

    await seed();
    await b.api('DELETE', `/tracks/${track.id}/plan?scope=overdue`);
    expect(await titles()).toEqual(['feita', 'futura', 'outra-trilha']);

    await seed();
    await b.api('DELETE', `/tracks/${track.id}/plan?scope=all`);
    expect(await titles()).toEqual(['outra-trilha']);
    expect((await b.api('DELETE', `/tracks/${track.id}/plan?scope=xyz`)).statusCode).toBe(400);
  });

  it('apagar atrasadas leva as de todas as trilhas e só as da própria conta', async () => {
    await h.prisma.planItem.deleteMany({ where: { userId: b.id } });
    const t1 = (await b.api('POST', '/tracks', { name: uniq('a1') })).json() as { id: string };
    const t2 = (await b.api('POST', '/tracks', { name: uniq('a2') })).json() as { id: string };
    await mk(b, t1.id, day(-3), 'x');
    await mk(b, t2.id, day(-1), 'y');
    await mk(b, t2.id, day(1), 'futura');
    expect((await b.api('DELETE', '/plan/overdue')).json()).toEqual({ removed: 2 });
    expect((await b.api('GET', '/plan/overdue')).json()).toEqual({ count: 0, minutes: 0 });
    expect((await plan(b, day(-10), day(10))).map((i) => i.title)).toEqual(['futura']);
  });
});
