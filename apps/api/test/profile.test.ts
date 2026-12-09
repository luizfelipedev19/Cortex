import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authUserResponseSchema, profileStatsSchema } from '@cortex/shared';
import { addUser, deleteTestUser, nextIp, setupHarness } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let a: TestUser;
let b: TestUser;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('conteudo-png-de-teste'.repeat(10)),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('conteudo-jpeg-de-teste'.repeat(10))]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBPVP8 conteudo')]);

function put(u: TestUser, kind: 'avatar' | 'banner', body: Buffer, type: string) {
  return h.app.inject({
    method: 'PUT',
    url: `/api/v1/profile/${kind}`,
    payload: body,
    remoteAddress: nextIp(),
    headers: { cookie: u.cookie, 'content-type': type },
  });
}
const get = (u: TestUser, kind: 'avatar' | 'banner') => u.api('GET', `/profile/${kind}`);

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

describe('foto de perfil e banner', () => {
  it('envia, lê de volta, troca (versão sobe) e remove', async () => {
    const up = await put(a, 'avatar', PNG, 'image/png');
    expect(up.statusCode).toBe(200);
    expect(up.json()).toEqual({ avatarVersion: 1, bannerVersion: 0 });

    const res = await get(a, 'avatar');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    // nunca reaproveita do cache sem perguntar (navegador compartilhado entre contas)
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(res.headers.vary).toContain('Cookie');
    const etag = res.headers.etag as string;
    const cond = await h.app.inject({
      method: 'GET',
      url: '/api/v1/profile/avatar',
      remoteAddress: nextIp(),
      headers: { cookie: a.cookie, 'if-none-match': etag },
    });
    expect(cond.statusCode).toBe(304);
    // a mesma URL e o mesmo ETag, numa conta SEM foto, não devolvem a foto de outra
    const other = await h.app.inject({
      method: 'GET',
      url: '/api/v1/profile/avatar',
      remoteAddress: nextIp(),
      headers: { cookie: b.cookie, 'if-none-match': etag },
    });
    expect(other.statusCode).toBe(404);
    expect(Buffer.from(res.rawPayload).equals(PNG)).toBe(true);

    const me = authUserResponseSchema.parse((await a.api('GET', '/auth/me')).json());
    expect(me.user.avatarVersion).toBe(1);

    const again = await put(a, 'avatar', JPEG, 'image/jpeg');
    expect(again.json().avatarVersion).toBe(2);
    expect((await get(a, 'avatar')).headers['content-type']).toBe('image/jpeg');

    const banner = await put(a, 'banner', WEBP, 'image/webp');
    expect(banner.json()).toEqual({ avatarVersion: 2, bannerVersion: 1 });

    expect((await a.api('DELETE', '/profile/avatar')).statusCode).toBe(204);
    expect((await get(a, 'avatar')).statusCode).toBe(404);
    expect(authUserResponseSchema.parse((await a.api('GET', '/auth/me')).json()).user.avatarVersion).toBe(0);
    // o banner não foi afetado
    expect((await get(a, 'banner')).statusCode).toBe(200);
    await a.api('DELETE', '/profile/banner');
  });

  it('rejeita tipos não permitidos (SVG, texto, HTML) e bytes que não batem com o tipo', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect((await put(a, 'avatar', svg, 'image/svg+xml')).statusCode).toBe(415);
    expect((await put(a, 'avatar', Buffer.from('<html>'), 'text/html')).statusCode).toBe(415);
    expect((await put(a, 'avatar', PNG, 'application/octet-stream')).statusCode).toBe(415);
    // declara PNG mas manda JPEG / texto / SVG disfarçado
    expect((await put(a, 'avatar', JPEG, 'image/png')).statusCode).toBe(400);
    expect((await put(a, 'avatar', svg, 'image/png')).statusCode).toBe(400);
    expect((await put(a, 'avatar', Buffer.from('nao sou imagem de verdade'), 'image/webp')).statusCode).toBe(400);
    expect((await get(a, 'avatar')).statusCode).toBe(404); // nada foi gravado
  });

  it('limita o tamanho: avatar até 350 KB, banner até 900 KB', async () => {
    const big = (n: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)]);
    expect((await put(a, 'avatar', big(360_000), 'image/jpeg')).statusCode).toBe(413);
    expect((await put(a, 'avatar', big(300_000), 'image/jpeg')).statusCode).toBe(200);
    expect((await put(a, 'banner', big(850_000), 'image/jpeg')).statusCode).toBe(200);
    expect((await put(a, 'banner', big(950_000), 'image/jpeg')).statusCode).toBe(413);
    // corpo gigante: recusado sem derrubar o servidor
    expect([413, 400]).toContain((await put(a, 'banner', big(1_500_000), 'image/jpeg')).statusCode);
    await a.api('DELETE', '/profile/avatar');
    await a.api('DELETE', '/profile/banner');
  });

  it('corpo vazio e "kind" desconhecido', async () => {
    expect((await put(a, 'avatar', Buffer.alloc(0), 'image/png')).statusCode).toBe(400);
    const res = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/profile/capa',
      payload: PNG,
      remoteAddress: nextIp(),
      headers: { cookie: a.cookie, 'content-type': 'image/png' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('exige login', async () => {
    expect((await h.anon('GET', '/profile/avatar')).statusCode).toBe(401);
    const res = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/profile/avatar',
      payload: PNG,
      remoteAddress: nextIp(),
      headers: { 'content-type': 'image/png' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('isolamento: a imagem de A não aparece para B, e B não mexe na de A', async () => {
    await put(a, 'avatar', PNG, 'image/png');
    expect((await get(b, 'avatar')).statusCode).toBe(404);
    expect((await b.api('DELETE', '/profile/avatar')).statusCode).toBe(204);
    expect((await get(a, 'avatar')).statusCode).toBe(200); // a de A continua
    expect(authUserResponseSchema.parse((await a.api('GET', '/auth/me')).json()).user.avatarVersion).toBeGreaterThan(0);

    await put(b, 'avatar', JPEG, 'image/jpeg');
    const ra = await get(a, 'avatar');
    const rb = await get(b, 'avatar');
    expect(Buffer.from(ra.rawPayload).equals(PNG)).toBe(true);
    expect(Buffer.from(rb.rawPayload).equals(JPEG)).toBe(true);
    await a.api('DELETE', '/profile/avatar');
    await b.api('DELETE', '/profile/avatar');
  });

  it('excluir a conta apaga as imagens dela', async () => {
    const c = await addUser(h);
    await put(c, 'avatar', PNG, 'image/png');
    await put(c, 'banner', WEBP, 'image/webp');
    const count = async () => Number((await h.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM user_images WHERE user_id = @P1', c.id))[0]!.n);
    expect(await count()).toBe(2);
    await deleteTestUser(h.prisma, c.id);
    expect(await count()).toBe(0);
  });
});

describe('frase do perfil e estatísticas', () => {
  it('define, troca e apaga a frase; recusa texto longo demais', async () => {
    const set = await a.api('PATCH', '/auth/me', { headline: '  Estudando para a AWS CLF-C02  ' });
    expect(set.statusCode).toBe(200);
    expect(set.json().user.headline).toBe('Estudando para a AWS CLF-C02');
    expect((await a.api('GET', '/auth/me')).json().user.headline).toBe('Estudando para a AWS CLF-C02');
    expect((await a.api('PATCH', '/auth/me', { headline: 'x'.repeat(121) })).statusCode).toBe(400);
    const cleared = await a.api('PATCH', '/auth/me', { headline: '   ' });
    expect(cleared.json().user.headline).toBeNull();
  });

  it('GET /profile/stats traz os totais da própria conta (nunca os de outra)', async () => {
    const q = (await b.api('POST', '/questions', {
      type: 'single',
      statementMd: `perfil ${Date.now()}`,
      options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }],
    })).json();
    await b.api('POST', `/questions/${q.id}/attempts`, {
      attemptId: crypto.randomUUID(), version: q.version, selectedOptionIds: [q.options[0].id], responseMs: 3000,
    });
    const sb = profileStatsSchema.parse((await b.api('GET', '/profile/stats')).json());
    const sa = profileStatsSchema.parse((await a.api('GET', '/profile/stats')).json());
    expect(sb.attempts).toBeGreaterThanOrEqual(1);
    expect(sb.correctAttempts).toBeGreaterThanOrEqual(1);
    expect(sa.attempts).toBe(0);
    expect(sb.achievementsTotal).toBeGreaterThan(0);
    expect(sb.recent.length).toBeGreaterThanOrEqual(1);
    expect(Date.parse(sb.memberSince)).toBeLessThanOrEqual(Date.now());
  });
});
