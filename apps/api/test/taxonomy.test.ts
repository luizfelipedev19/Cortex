import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { domainSchema, topicSchema, trackSchema } from '@cortex/shared';
import type { Domain, Topic, Track } from '@cortex/shared';
import { expectIso, setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
const createdTrackIds = new Set<string>();

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  for (const id of createdTrackIds) {
    const res = await h.api('DELETE', `/tracks/${id}`);
    if (res.statusCode !== 204 && res.statusCode !== 404) {
      // Fallback caso o DELETE da API falhe: topics folha primeiro (parent é NoAction).
      for (let guard = 0; guard < 50; guard++) {
        const del = await h.prisma.topic.deleteMany({
          where: { trackId: id, children: { none: {} } },
        });
        if (del.count === 0) break;
      }
      await h.prisma.track.deleteMany({ where: { id } });
    }
  }
  await h.close();
});

async function createTrack(name = uniq('track'), description?: string): Promise<Track> {
  const res = await h.api('POST', '/tracks', description === undefined ? { name } : { name, description });
  expect(res.statusCode).toBe(201);
  const track = trackSchema.parse(res.json());
  createdTrackIds.add(track.id);
  return track;
}

async function createDomain(trackId: string, name: string, weightPercent: number): Promise<Domain> {
  const res = await h.api('POST', `/tracks/${trackId}/domains`, { name, weightPercent });
  expect([200, 201]).toContain(res.statusCode);
  return domainSchema.parse(res.json());
}

async function createTopic(body: {
  trackId: string;
  name?: string;
  parentId?: string | null;
  domainId?: string | null;
}): Promise<Topic> {
  const res = await h.api('POST', '/topics', { name: uniq('topic'), ...body });
  expect([200, 201]).toContain(res.statusCode);
  return topicSchema.parse(res.json());
}

async function listTracks(): Promise<Track[]> {
  const res = await h.api('GET', '/tracks');
  expect(res.statusCode).toBe(200);
  const body = res.json() as { items: unknown[] };
  expect(Array.isArray(body.items)).toBe(true);
  return body.items.map((t) => trackSchema.parse(t));
}

async function findTrack(id: string): Promise<Track | undefined> {
  return (await listTracks()).find((t) => t.id === id);
}

async function listTopics(trackId: string): Promise<Topic[]> {
  const res = await h.api('GET', `/tracks/${trackId}/topics`);
  expect(res.statusCode).toBe(200);
  const body = res.json() as { items: unknown[] };
  return body.items.map((t) => topicSchema.parse(t));
}

describe('401 sem cookie (taxonomia)', () => {
  const id = randomUUID();
  it.each([
    ['GET', '/tracks', undefined],
    ['POST', '/tracks', { name: 'x' }],
    ['PATCH', `/tracks/${id}`, { name: 'x' }],
    ['DELETE', `/tracks/${id}`, undefined],
    ['POST', `/tracks/${id}/domains`, { name: 'x', weightPercent: 10 }],
    ['PATCH', `/domains/${id}`, { name: 'x' }],
    ['DELETE', `/domains/${id}`, undefined],
    ['GET', `/tracks/${id}/topics`, undefined],
    ['POST', '/topics', { trackId: id, name: 'x' }],
    ['PATCH', `/topics/${id}`, { name: 'x' }],
    ['DELETE', `/topics/${id}`, undefined],
  ] as const)('%s %s', async (method, url, payload) => {
    const res = await h.anon(method, url, payload);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('POST /tracks sem cookie não cria nada', async () => {
    const name = uniq('anon-track');
    await h.anon('POST', '/tracks', { name });
    expect(await h.prisma.track.count({ where: { name } })).toBe(0);
  });
});

describe('Trilhas', () => {
  it('POST /tracks → 201 com Track completo (domains vazio, weightTotal 0, datas ISO)', async () => {
    const name = uniq('track');
    const res = await h.api('POST', '/tracks', { name, description: 'desc' });
    expect(res.statusCode).toBe(201);
    const t = trackSchema.parse(res.json());
    createdTrackIds.add(t.id);
    expect(t.name).toBe(name);
    expect(t.description).toBe('desc');
    expect(t.domains).toEqual([]);
    expect(t.weightTotal).toBe(0);
    expectIso(t.createdAt);
    expectIso(t.updatedAt);
  });

  it('POST /tracks sem description → description null', async () => {
    const t = await createTrack();
    expect(t.description).toBeNull();
  });

  it('POST /tracks faz trim do nome', async () => {
    const base = uniq('trim');
    const t = await createTrack(`  ${base}  `);
    expect(t.name).toBe(base);
  });

  it.each([
    ['sem name', {}],
    ['name vazio', { name: '' }],
    ['name só espaços', { name: '   ' }],
    ['name > 200', { name: 'n'.repeat(201) }],
    ['description > 2000', { name: 'ok', description: 'd'.repeat(2001) }],
    ['name não-string', { name: 123 }],
  ])('POST /tracks 400: %s', async (_l, payload) => {
    const res = await h.api('POST', '/tracks', payload);
    expect(res.statusCode).toBe(400);
  });

  it('GET /tracks inclui a trilha com domains e weightTotal = soma (60 + 30 → 90)', async () => {
    const t = await createTrack();
    const d1 = await createDomain(t.id, 'D60', 60);
    const d2 = await createDomain(t.id, 'D30', 30);
    expect(d1.trackId).toBe(t.id);
    expect(d1.weightPercent).toBe(60);

    const found = await findTrack(t.id);
    expect(found).toBeDefined();
    expect(found!.weightTotal).toBe(90);
    expect(found!.domains.map((d) => d.id).sort()).toEqual([d1.id, d2.id].sort());
    const byId = new Map(found!.domains.map((d) => [d.id, d]));
    expect(byId.get(d1.id)).toMatchObject({ name: 'D60', weightPercent: 60, trackId: t.id });
    expect(byId.get(d2.id)).toMatchObject({ name: 'D30', weightPercent: 30, trackId: t.id });
  });

  it('soma ≠ 100 não bloqueia: domínios somando 130 são aceitos', async () => {
    const t = await createTrack();
    await createDomain(t.id, 'A', 70);
    await createDomain(t.id, 'B', 60);
    expect((await findTrack(t.id))!.weightTotal).toBe(130);
  });

  it('domains de uma trilha não aparecem em outra', async () => {
    const a = await createTrack();
    const b = await createTrack();
    await createDomain(a.id, 'só-de-A', 50);
    const tb = await findTrack(b.id);
    expect(tb!.domains).toEqual([]);
    expect(tb!.weightTotal).toBe(0);
  });

  it('PATCH /tracks/:id altera nome e description; parcial preserva o resto', async () => {
    const t = await createTrack(uniq('orig'), 'd0');
    const newName = uniq('renamed');
    const res = await h.api('PATCH', `/tracks/${t.id}`, { name: newName });
    expect(res.statusCode).toBe(200);
    let found = await findTrack(t.id);
    expect(found!.name).toBe(newName);
    expect(found!.description).toBe('d0');

    const res2 = await h.api('PATCH', `/tracks/${t.id}`, { description: 'd1' });
    expect(res2.statusCode).toBe(200);
    found = await findTrack(t.id);
    expect(found!.name).toBe(newName);
    expect(found!.description).toBe('d1');
  });

  it('PATCH /tracks/:id 400 com name vazio e não altera', async () => {
    const t = await createTrack();
    const res = await h.api('PATCH', `/tracks/${t.id}`, { name: '' });
    expect(res.statusCode).toBe(400);
    expect((await findTrack(t.id))!.name).toBe(t.name);
  });

  it('PATCH /tracks/:id 404 para trilha inexistente', async () => {
    const res = await h.api('PATCH', `/tracks/${randomUUID()}`, { name: 'x' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found' });
  });

  it('DELETE /tracks/:id → 204; some da lista; topics apagados; GET topics → 404', async () => {
    const t = await createTrack();
    await createDomain(t.id, 'D', 100);
    const root = await createTopic({ trackId: t.id });
    const child = await createTopic({ trackId: t.id, parentId: root.id });
    await createTopic({ trackId: t.id, parentId: child.id });

    const res = await h.api('DELETE', `/tracks/${t.id}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    expect(await findTrack(t.id)).toBeUndefined();
    expect(await h.prisma.topic.count({ where: { trackId: t.id } })).toBe(0);
    expect(await h.prisma.domain.count({ where: { trackId: t.id } })).toBe(0);

    const topics = await h.api('GET', `/tracks/${t.id}/topics`);
    expect(topics.statusCode).toBe(404);
    expect(topics.json()).toMatchObject({ error: 'not_found' });

    // Segundo DELETE: a trilha não existe mais.
    expect((await h.api('DELETE', `/tracks/${t.id}`)).statusCode).toBe(404);
  });

  it('DELETE de uma trilha não toca nos topics de outra', async () => {
    const a = await createTrack();
    const b = await createTrack();
    const tb = await createTopic({ trackId: b.id });
    await createTopic({ trackId: a.id });
    expect((await h.api('DELETE', `/tracks/${a.id}`)).statusCode).toBe(204);
    expect((await listTopics(b.id)).map((x) => x.id)).toEqual([tb.id]);
  });

  it('404 / 400 em ids de trilha', async () => {
    expect((await h.api('DELETE', `/tracks/${randomUUID()}`)).statusCode).toBe(404);
    expect((await h.api('GET', `/tracks/${randomUUID()}/topics`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/tracks/not-a-uuid')).statusCode).toBe(400);
    expect((await h.api('PATCH', '/tracks/not-a-uuid', { name: 'x' })).statusCode).toBe(400);
    expect((await h.api('GET', '/tracks/not-a-uuid/topics')).statusCode).toBe(400);
  });
});

describe('Domínios', () => {
  it('POST com trilha inexistente → 404', async () => {
    const res = await h.api('POST', `/tracks/${randomUUID()}/domains`, {
      name: 'x',
      weightPercent: 10,
    });
    expect(res.statusCode).toBe(404);
  });

  it.each([
    ['weightPercent > 100', { name: 'x', weightPercent: 101 }],
    ['weightPercent < 0', { name: 'x', weightPercent: -1 }],
    ['weightPercent decimal', { name: 'x', weightPercent: 10.5 }],
    ['sem weightPercent', { name: 'x' }],
    ['name vazio', { name: '', weightPercent: 10 }],
  ])('POST 400: %s (e não cria)', async (_l, payload) => {
    const t = await createTrack();
    const res = await h.api('POST', `/tracks/${t.id}/domains`, payload);
    expect(res.statusCode).toBe(400);
    expect((await findTrack(t.id))!.domains).toEqual([]);
  });

  it('limites 0 e 100 são aceitos', async () => {
    const t = await createTrack();
    await createDomain(t.id, 'zero', 0);
    await createDomain(t.id, 'cem', 100);
    expect((await findTrack(t.id))!.weightTotal).toBe(100);
  });

  it('PATCH /domains/:id altera peso e reflete no weightTotal; parcial preserva nome', async () => {
    const t = await createTrack();
    const d1 = await createDomain(t.id, 'D60', 60);
    await createDomain(t.id, 'D30', 30);

    const res = await h.api('PATCH', `/domains/${d1.id}`, { weightPercent: 70 });
    expect(res.statusCode).toBe(200);
    const found = await findTrack(t.id);
    expect(found!.weightTotal).toBe(100);
    expect(found!.domains.find((d) => d.id === d1.id)).toMatchObject({
      name: 'D60',
      weightPercent: 70,
    });

    const res2 = await h.api('PATCH', `/domains/${d1.id}`, { name: 'Renomeado' });
    expect(res2.statusCode).toBe(200);
    expect((await findTrack(t.id))!.domains.find((d) => d.id === d1.id)).toMatchObject({
      name: 'Renomeado',
      weightPercent: 70,
    });
  });

  it('PATCH /domains/:id 400 com peso inválido, 404 inexistente, 400 id malformado', async () => {
    const t = await createTrack();
    const d = await createDomain(t.id, 'D', 40);
    expect((await h.api('PATCH', `/domains/${d.id}`, { weightPercent: 101 })).statusCode).toBe(400);
    expect((await findTrack(t.id))!.weightTotal).toBe(40);
    expect((await h.api('PATCH', `/domains/${randomUUID()}`, { name: 'x' })).statusCode).toBe(404);
    expect((await h.api('PATCH', '/domains/xyz', { name: 'x' })).statusCode).toBe(400);
  });

  it('DELETE /domains/:id → 204, sai do weightTotal; topic do domínio fica com domainId null', async () => {
    const t = await createTrack();
    const d1 = await createDomain(t.id, 'D60', 60);
    const d2 = await createDomain(t.id, 'D30', 30);
    const topic = await createTopic({ trackId: t.id, domainId: d1.id });
    expect(topic.domainId).toBe(d1.id);

    const res = await h.api('DELETE', `/domains/${d1.id}`);
    expect(res.statusCode).toBe(204);
    const found = await findTrack(t.id);
    expect(found!.weightTotal).toBe(30);
    expect(found!.domains.map((d) => d.id)).toEqual([d2.id]);

    const topics = await listTopics(t.id);
    expect(topics.find((x) => x.id === topic.id)).toMatchObject({ domainId: null });

    expect((await h.api('DELETE', `/domains/${d1.id}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/domains/xyz')).statusCode).toBe(400);
  });
});

describe('Temas', () => {
  it('POST /topics na raiz e com parentId; GET lista plana com parentId/domainId/position', async () => {
    const t = await createTrack();
    const d = await createDomain(t.id, 'D', 50);
    const rootName = uniq('root');
    const root = await createTopic({ trackId: t.id, name: rootName, domainId: d.id });
    expect(root.parentId).toBeNull();
    expect(root.name).toBe(rootName);
    const child = await createTopic({ trackId: t.id, parentId: root.id });
    expect(child.parentId).toBe(root.id);
    const grand = await createTopic({ trackId: t.id, parentId: child.id });

    const list = await listTopics(t.id);
    expect(list.map((x) => x.id).sort()).toEqual([root.id, child.id, grand.id].sort());
    const byId = new Map(list.map((x) => [x.id, x]));
    expect(byId.get(root.id)).toMatchObject({ parentId: null, domainId: d.id, name: rootName });
    expect(byId.get(child.id)).toMatchObject({ parentId: root.id, domainId: null });
    expect(byId.get(grand.id)).toMatchObject({ parentId: child.id });
    for (const x of list) expect(Number.isInteger(x.position)).toBe(true);
  });

  it('GET /tracks/:id/topics não vaza topics de outra trilha', async () => {
    const a = await createTrack();
    const b = await createTrack();
    const ta = await createTopic({ trackId: a.id });
    await createTopic({ trackId: b.id });
    expect((await listTopics(a.id)).map((x) => x.id)).toEqual([ta.id]);
  });

  it('GET /tracks/:id/topics de trilha sem temas → items vazio', async () => {
    const t = await createTrack();
    expect(await listTopics(t.id)).toEqual([]);
  });

  it.each([
    ['sem trackId', () => ({ name: 'x' })],
    ['trackId malformado', () => ({ trackId: 'abc', name: 'x' })],
    ['name vazio', (tid: string) => ({ trackId: tid, name: '' })],
    ['name > 200', (tid: string) => ({ trackId: tid, name: 'n'.repeat(201) })],
    ['parentId malformado', (tid: string) => ({ trackId: tid, name: 'x', parentId: 'abc' })],
  ])('POST /topics 400: %s', async (_l, build) => {
    const t = await createTrack();
    const res = await h.api('POST', '/topics', build(t.id));
    expect(res.statusCode).toBe(400);
    expect(await listTopics(t.id)).toEqual([]);
  });

  it('POST /topics com trackId inexistente → 4xx (não 5xx) e não cria', async () => {
    const name = uniq('orphan');
    const res = await h.api('POST', '/topics', { trackId: randomUUID(), name });
    expect([400, 404]).toContain(res.statusCode);
    expect(await h.prisma.topic.count({ where: { name } })).toBe(0);
  });

  it('POST /topics com parent de outra trilha → 400 e não cria', async () => {
    const a = await createTrack();
    const b = await createTrack();
    const pb = await createTopic({ trackId: b.id });
    const res = await h.api('POST', '/topics', { trackId: a.id, parentId: pb.id, name: 'x' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_parent' });
    expect(await listTopics(a.id)).toEqual([]);
  });

  it('POST /topics com domain de outra trilha → 400 e não cria', async () => {
    const a = await createTrack();
    const b = await createTrack();
    const db = await createDomain(b.id, 'Db', 10);
    const res = await h.api('POST', '/topics', { trackId: a.id, domainId: db.id, name: 'x' });
    expect(res.statusCode).toBe(400);
    expect(await listTopics(a.id)).toEqual([]);
  });

  describe('PATCH /topics/:id', () => {
    let track: Track;
    let other: Track;
    let root: Topic;
    let child: Topic;
    let grand: Topic;
    let sibling: Topic;
    let foreign: Topic;

    beforeAll(async () => {
      track = await createTrack();
      other = await createTrack();
      root = await createTopic({ trackId: track.id });
      child = await createTopic({ trackId: track.id, parentId: root.id });
      grand = await createTopic({ trackId: track.id, parentId: child.id });
      sibling = await createTopic({ trackId: track.id });
      foreign = await createTopic({ trackId: other.id });
    });

    const parentOf = async (id: string): Promise<string | null | undefined> =>
      (await listTopics(track.id)).find((x) => x.id === id)?.parentId;

    it('renomeia e altera position; parcial preserva parentId', async () => {
      const name = uniq('renamed');
      const res = await h.api('PATCH', `/topics/${grand.id}`, { name, position: 3 });
      expect(res.statusCode).toBe(200);
      const after = (await listTopics(track.id)).find((x) => x.id === grand.id)!;
      expect(after).toMatchObject({ name, position: 3, parentId: child.id });
    });

    it('parentId para tema de outra trilha → 400 invalid_parent, sem alterar', async () => {
      const res = await h.api('PATCH', `/topics/${child.id}`, { parentId: foreign.id });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid_parent' });
      expect(await parentOf(child.id)).toBe(root.id);
    });

    it('parentId = o próprio id → 400, sem alterar', async () => {
      const res = await h.api('PATCH', `/topics/${child.id}`, { parentId: child.id });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid_parent' });
      expect(await parentOf(child.id)).toBe(root.id);
    });

    it('parentId = filho direto → 400 invalid_parent', async () => {
      const res = await h.api('PATCH', `/topics/${root.id}`, { parentId: child.id });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid_parent' });
      expect(await parentOf(root.id)).toBeNull();
    });

    it('parentId = descendente profundo (neto) → 400 invalid_parent', async () => {
      const res = await h.api('PATCH', `/topics/${root.id}`, { parentId: grand.id });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid_parent' });
      expect(await parentOf(root.id)).toBeNull();
    });

    it('parentId inexistente (uuid válido) → 4xx, sem alterar', async () => {
      const res = await h.api('PATCH', `/topics/${child.id}`, { parentId: randomUUID() });
      expect([400, 404]).toContain(res.statusCode);
      expect(await parentOf(child.id)).toBe(root.id);
    });

    it('mover para irmão da mesma trilha é permitido; null volta para a raiz', async () => {
      const res = await h.api('PATCH', `/topics/${sibling.id}`, { parentId: root.id });
      expect(res.statusCode).toBe(200);
      expect(await parentOf(sibling.id)).toBe(root.id);

      const res2 = await h.api('PATCH', `/topics/${sibling.id}`, { parentId: null });
      expect(res2.statusCode).toBe(200);
      expect(await parentOf(sibling.id)).toBeNull();
    });

    it('mover um nó intermediário leva a subárvore junto (neto continua sob o filho)', async () => {
      const res = await h.api('PATCH', `/topics/${child.id}`, { parentId: sibling.id });
      expect(res.statusCode).toBe(200);
      expect(await parentOf(child.id)).toBe(sibling.id);
      expect(await parentOf(grand.id)).toBe(child.id);
      // sibling agora é ancestral de grand: pôr sibling sob grand fecharia um ciclo.
      const cyc = await h.api('PATCH', `/topics/${sibling.id}`, { parentId: grand.id });
      expect(cyc.statusCode).toBe(400);
      expect(cyc.json()).toMatchObject({ error: 'invalid_parent' });
      // root deixou de ser ancestral: pode ir para baixo de grand.
      const ok = await h.api('PATCH', `/topics/${root.id}`, { parentId: grand.id });
      expect(ok.statusCode).toBe(200);
      expect(await parentOf(root.id)).toBe(grand.id);
    });

    it('domainId de outra trilha → 400', async () => {
      const dOther = await createDomain(other.id, 'Dx', 10);
      const res = await h.api('PATCH', `/topics/${grand.id}`, { domainId: dOther.id });
      expect(res.statusCode).toBe(400);
    });

    it('400 com body inválido (name vazio, position negativa)', async () => {
      expect((await h.api('PATCH', `/topics/${grand.id}`, { name: '' })).statusCode).toBe(400);
      expect((await h.api('PATCH', `/topics/${grand.id}`, { position: -1 })).statusCode).toBe(400);
    });

    it('404 para id inexistente; 400 para id malformado', async () => {
      const r404 = await h.api('PATCH', `/topics/${randomUUID()}`, { name: 'x' });
      expect(r404.statusCode).toBe(404);
      expect(r404.json()).toMatchObject({ error: 'not_found' });
      expect((await h.api('PATCH', '/topics/not-a-uuid', { name: 'x' })).statusCode).toBe(400);
    });
  });

  describe('DELETE /topics/:id', () => {
    it('com filho → 409 topic_has_children e nada é apagado', async () => {
      const t = await createTrack();
      const p = await createTopic({ trackId: t.id });
      const c = await createTopic({ trackId: t.id, parentId: p.id });
      const res = await h.api('DELETE', `/topics/${p.id}`);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: 'topic_has_children' });
      expect((await listTopics(t.id)).map((x) => x.id).sort()).toEqual([p.id, c.id].sort());
    });

    it('folha → 204; some da lista; depois o pai (agora folha) também pode ser apagado', async () => {
      const t = await createTrack();
      const p = await createTopic({ trackId: t.id });
      const c = await createTopic({ trackId: t.id, parentId: p.id });

      const res = await h.api('DELETE', `/topics/${c.id}`);
      expect(res.statusCode).toBe(204);
      expect(res.body).toBe('');
      expect((await listTopics(t.id)).map((x) => x.id)).toEqual([p.id]);

      expect((await h.api('DELETE', `/topics/${p.id}`)).statusCode).toBe(204);
      expect(await listTopics(t.id)).toEqual([]);
      // a trilha continua existindo
      expect(await findTrack(t.id)).toBeDefined();
    });

    it('404 para id inexistente (inclusive já apagado); 400 para malformado', async () => {
      const t = await createTrack();
      const leaf = await createTopic({ trackId: t.id });
      expect((await h.api('DELETE', `/topics/${leaf.id}`)).statusCode).toBe(204);
      const again = await h.api('DELETE', `/topics/${leaf.id}`);
      expect(again.statusCode).toBe(404);
      expect(again.json()).toMatchObject({ error: 'not_found' });
      expect((await h.api('DELETE', `/topics/${randomUUID()}`)).statusCode).toBe(404);
      expect((await h.api('DELETE', '/topics/123')).statusCode).toBe(400);
    });
  });
});
