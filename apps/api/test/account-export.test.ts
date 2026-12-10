import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});
afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('exportar meus dados', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/account/export')).statusCode).toBe(401);
  });

  it('baixa só os dados da própria conta, sem segredos', async () => {
    const mine = uniq('minha-nota');
    const theirs = uniq('nota-do-outro');
    await h.api('POST', '/notes', { title: mine, bodyMd: 'corpo', tags: ['alfa'] });
    await b.api('POST', '/notes', { title: theirs, bodyMd: 'segredo-do-b' });
    await h.api('POST', '/cards', { type: 'basic', frontMd: 'frente', backMd: 'verso' });
    await h.api('PUT', '/ai/settings', {
      provider: 'nvidia',
      protocol: 'openai',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      model: 'm',
      apiKey: 'nvapi-CHAVE-SECRETA-123',
    });

    const res = await h.api('GET', '/account/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment; filename="cortexo-meus-dados-');
    expect(res.headers['cache-control']).toBe('no-store');
    const data = res.json() as { notes: { title: string; tags: string[] }[]; cards: unknown[]; account: { email: string } };
    expect(data.account.email).toBe(h.email);
    expect(data.notes.map((n) => n.title)).toContain(mine);
    expect(data.notes.find((n) => n.title === mine)!.tags).toEqual(['alfa']);
    expect(data.cards.length).toBeGreaterThan(0);

    expect(res.body).not.toContain(theirs);
    expect(res.body).not.toContain('segredo-do-b');
    expect(res.body).not.toContain('nvapi-CHAVE-SECRETA-123');
    expect(res.body.toLowerCase()).not.toContain('passwordhash');
    expect(res.body).not.toContain('key_enc');
  });
});
