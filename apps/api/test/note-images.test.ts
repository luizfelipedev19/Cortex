import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, nextIp, setupHarness } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let a: TestUser;
let b: TestUser;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('imagem-de-nota'.repeat(10)),
]);

const post = (u: TestUser, body: Buffer, type: string) =>
  h.app.inject({
    method: 'POST',
    url: '/api/v1/note-images',
    payload: body,
    remoteAddress: nextIp(),
    headers: { cookie: u.cookie, 'content-type': type },
  });

beforeAll(async () => {
  h = await setupHarness();
  a = await addUser(h);
  b = await addUser(h);
});

afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, a.id);
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('imagens de nota', () => {
  it('envia e lê de volta com cabeçalhos seguros', async () => {
    const up = await post(a, PNG, 'image/png');
    expect(up.statusCode).toBe(201);
    const { id, url } = up.json() as { id: string; url: string };
    expect(url).toBe(`/api/v1/note-images/${id}`);

    const res = await a.api('GET', `/note-images/${id}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(Buffer.from(res.rawPayload).equals(PNG)).toBe(true);
  });

  it('outra conta recebe 404 (isolamento)', async () => {
    const { id } = (await post(a, PNG, 'image/png')).json() as { id: string };
    expect((await b.api('GET', `/note-images/${id}`)).statusCode).toBe(404);
  });

  it('exige login', async () => {
    const res = await h.app.inject({ method: 'GET', url: `/api/v1/note-images/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`, remoteAddress: nextIp() });
    expect(res.statusCode).toBe(401);
  });

  it('recusa SVG, tipo falso e arquivo vazio', async () => {
    expect((await post(a, Buffer.from('<svg onload=alert(1)/>'), 'image/svg+xml')).statusCode).toBe(415);
    expect((await post(a, Buffer.from('nao sou png de verdade'), 'image/png')).statusCode).toBe(400);
    expect((await post(a, Buffer.alloc(0), 'image/png')).statusCode).toBe(400);
  });

  it('recusa imagem maior que o limite', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2_100_000)]);
    expect((await post(a, big, 'image/png')).statusCode).toBe(413);
  });
});
