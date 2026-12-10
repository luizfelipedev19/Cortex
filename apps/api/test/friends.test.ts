import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness; // A
let b: TestUser;
let c: TestUser;
let codeA = '';
let codeB = '';

type Overview = {
  code: string;
  visible: boolean;
  friends: { friendshipId: string | null; displayName: string; isMe: boolean; stats: { xp: number; streak: number } | null }[];
  incoming: { id: string; displayName: string }[];
  outgoing: { id: string; displayName: string }[];
};
const overview = async (u: { api: Harness['api'] }) => (await u.api('GET', '/friends')).json() as Overview;

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
  c = await addUser(h);
  codeA = (await overview(h)).code;
  codeB = (await overview(b)).code;
});
afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await deleteTestUser(h.prisma, c.id);
  await h.close();
});

describe('amigos', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/friends')).statusCode).toBe(401);
    expect((await h.anon('POST', '/friends/requests', { code: 'ABCD-EFGH' })).statusCode).toBe(401);
  });

  it('cada conta tem um código próprio, estável e no formato XXXX-XXXX', async () => {
    expect(codeA).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(codeA).not.toBe(codeB);
    expect((await overview(h)).code).toBe(codeA);
  });

  it('código inexistente, malformado e o próprio dão erros certos (sem revelar contas)', async () => {
    expect((await h.api('POST', '/friends/requests', { code: 'ZZZZ-ZZZZ' })).statusCode).toBe(404);
    expect((await h.api('POST', '/friends/requests', { code: 'abc' })).statusCode).toBe(400); // schema: mínimo de 4
    expect((await h.api('POST', '/friends/requests', { code: 'ABCDE' })).statusCode).toBe(404);
    expect((await h.api('POST', '/friends/requests', { code: codeA })).statusCode).toBe(400);
  });

  it('pedido → aceite → ranking com os dois; só números gerais', async () => {
    // B anota algo privado: não pode aparecer para A.
    await b.api('POST', '/notes', { title: 'DIARIO-PRIVADO-DO-B', bodyMd: 'segredo' });

    // A pede usando o código de B (com letras minúsculas e espaço)
    const lower = codeB.toLowerCase().replace('-', ' ');
    expect((await h.api('POST', '/friends/requests', { code: lower })).statusCode).toBe(204);
    expect((await h.api('POST', '/friends/requests', { code: codeB })).statusCode).toBe(409); // já existe

    const ovB = await overview(b);
    expect(ovB.incoming).toHaveLength(1);
    expect(ovB.friends.filter((f) => !f.isMe)).toHaveLength(0); // ainda não é amigo
    expect((await overview(h)).outgoing).toHaveLength(1);

    // quem pediu não pode aceitar o próprio pedido; outra conta também não
    const id = ovB.incoming[0]!.id;
    expect((await h.api('POST', `/friends/requests/${id}/accept`)).statusCode).toBe(404);
    expect((await c.api('POST', `/friends/requests/${id}/accept`)).statusCode).toBe(404);
    expect((await b.api('POST', `/friends/requests/${id}/accept`)).statusCode).toBe(204);

    const ovA = await overview(h);
    expect(ovA.friends.map((f) => [f.isMe, f.stats !== null])).toEqual([[true, true], [false, true]]);
    const friend = ovA.friends.find((f) => !f.isMe)!;
    expect(Object.keys(friend.stats!).sort()).toEqual(['streak', 'weekActiveDays', 'weekStudyMs', 'xp']);
    expect(JSON.stringify(ovA)).not.toContain('DIARIO-PRIVADO-DO-B');
    expect(JSON.stringify(ovA)).not.toContain(b.email);
    expect(JSON.stringify(ovA)).not.toContain(b.id);
    expect((await overview(c)).friends).toHaveLength(1); // C não vê ninguém
  });

  it('ocultar os números mostra só o nome, e dá para voltar a mostrar', async () => {
    expect((await b.api('PUT', '/friends/visibility', { visible: false })).statusCode).toBe(204);
    const hidden = (await overview(h)).friends.find((f) => !f.isMe)!;
    expect(hidden.stats).toBeNull();
    expect((await overview(b)).visible).toBe(false);
    await b.api('PUT', '/friends/visibility', { visible: true });
    expect((await overview(h)).friends.find((f) => !f.isMe)!.stats).not.toBeNull();
  });

  it('só os envolvidos desfazem a amizade', async () => {
    const fid = (await overview(h)).friends.find((f) => !f.isMe)!.friendshipId!;
    expect((await c.api('DELETE', `/friends/${fid}`)).statusCode).toBe(404);
    expect((await overview(h)).friends).toHaveLength(2);
    expect((await h.api('DELETE', `/friends/${fid}`)).statusCode).toBe(204);
    expect((await overview(h)).friends).toHaveLength(1);
    expect((await overview(b)).friends).toHaveLength(1);
  });

  it('pedido de volta aceita automaticamente; recusar apaga o pedido', async () => {
    // C pede a A; A pede a C de volta → viram amigos
    expect((await c.api('POST', '/friends/requests', { code: codeA })).statusCode).toBe(204);
    expect((await h.api('POST', '/friends/requests', { code: (await overview(c)).code })).statusCode).toBe(204);
    expect((await overview(h)).friends.filter((f) => !f.isMe)).toHaveLength(1);
    const fid = (await overview(h)).friends.find((f) => !f.isMe)!.friendshipId!;
    await h.api('DELETE', `/friends/${fid}`);

    // B pede a A; A recusa
    await b.api('POST', '/friends/requests', { code: codeA });
    const rid = (await overview(h)).incoming[0]!.id;
    expect((await h.api('DELETE', `/friends/${rid}`)).statusCode).toBe(204);
    expect((await overview(h)).incoming).toHaveLength(0);
  });

  it('gerar novo código invalida o antigo', async () => {
    const res = await h.api('POST', '/friends/code/regenerate');
    expect(res.statusCode).toBe(200);
    const fresh = (res.json() as { code: string }).code;
    expect(fresh).not.toBe(codeA);
    expect((await b.api('POST', '/friends/requests', { code: codeA })).statusCode).toBe(404);
    expect((await b.api('POST', '/friends/requests', { code: fresh })).statusCode).toBe(204);
  });

  it('excluir a conta apaga as amizades dela', async () => {
    const d = await addUser(h);
    const codeD = (await overview(d)).code;
    await h.api('POST', '/friends/requests', { code: codeD });
    await deleteTestUser(h.prisma, d.id);
    const rows = await h.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM friendships WHERE requester_id = @P1 OR addressee_id = @P1', d.id);
    expect(Number(rows[0]!.n)).toBe(0);
    expect((await overview(h)).outgoing.every((o) => o.displayName !== d.email.split('@')[0])).toBe(true);
  });
});
