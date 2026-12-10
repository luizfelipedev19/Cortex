import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

type Rw = { level: number; stage: { name: string }; items: { id: string; unlocked: boolean }[]; room: Record<string, string>; stamps: unknown[] };
const get = async (u: { api: Harness['api'] }) => (await u.api('GET', '/rewards')).json() as Rw;

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});
afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('recompensas', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/rewards')).statusCode).toBe(401);
    expect((await h.anon('PUT', '/rewards/room', { room: {} })).statusCode).toBe(401);
  });

  it('conta nova: nível 1, filhote, tudo bloqueado e sala vazia', async () => {
    const r = await get(b);
    expect(r.level).toBe(1);
    expect(r.stage.name).toBe('Filhote');
    expect(r.items.every((i) => !i.unlocked)).toBe(true);
    expect(r.room).toEqual({});
    expect(r.stamps).toEqual([]);
  });

  it('não coloca item bloqueado, de outro espaço ou inexistente; libera ao subir de nível', async () => {
    expect((await b.api('PUT', '/rewards/room', { room: { wall: 'poster' } })).statusCode).toBe(400);
    for (let i = 0; i < 10; i++) await b.api('POST', '/notes', { title: uniq('n'), bodyMd: 'x' }); // 10 notas × 10 XP = nível 2
    const r = await get(b);
    expect(r.level).toBe(2);
    expect(r.items.find((i) => i.id === 'poster')!.unlocked).toBe(true);
    expect((await b.api('PUT', '/rewards/room', { room: { shelf: 'poster' } })).statusCode).toBe(400);
    expect((await b.api('PUT', '/rewards/room', { room: { wall: 'nao-existe' } })).statusCode).toBe(400);
    const ok = await b.api('PUT', '/rewards/room', { room: { wall: 'poster' } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await get(b)).room).toEqual({ wall: 'poster' });
  });

  it('a sala é por conta', async () => {
    expect((await get(h)).room).toEqual({});
  });

  it('limpar um espaço o remove da sala', async () => {
    await b.api('PUT', '/rewards/room', { room: { wall: null } });
    expect((await get(b)).room).toEqual({});
  });

  it('passaporte: agrupa as respostas por tema e dá o selo pelo volume e acerto', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('pass') })).json() as { id: string };
    const name = uniq('Redes');
    const topic = (await b.api('POST', '/topics', { trackId: track.id, name })).json() as { id: string };
    const q = (await b.api('POST', '/questions', { type: 'true_false', statementMd: uniq('V ou F'), correctAnswer: true, topicId: topic.id })).json() as { id: string; options: { id: string; textMd: string }[] };
    const right = q.options.find((o) => /verdadeiro/i.test(o.textMd))!.id;
    const wrong = q.options.find((o) => o.id !== right)!.id;
    for (let i = 0; i < 20; i++) {
      const res = await b.api('POST', `/questions/${q.id}/attempts`, { attemptId: randomUUID(), version: 1, selectedOptionIds: [i < 15 ? right : wrong], responseMs: 1000 });
      expect(res.statusCode, res.body).toBe(201);
    }
    const stamp = ((await get(b)) as unknown as { stamps: { name: string; attempts: number; correct: number; tier: string }[] }).stamps.find((s) => s.name === name)!;
    expect(stamp).toMatchObject({ attempts: 20, correct: 15, tier: 'bronze' });
    // outra conta não vê este tema
    expect(((await get(h)) as unknown as { stamps: { name: string }[] }).stamps.some((s) => s.name === name)).toBe(false);
  });
});
