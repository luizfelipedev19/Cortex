import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { tagSchema, topicSchema } from '@cortex/shared';
import type { CardDetail, Topic } from '@cortex/shared';
import { buildApp } from '../src/app.js';
import { config, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures } from './helpers/fixtures.js';

let h: Harness;
const fx = new Fixtures(() => h);

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  // Se algum teste de concorrência deixou ciclo, desfaz só nas NOSSAS trilhas para o cleanup conseguir apagar.
  if (fx.trackIds.size > 0) {
    await h.prisma.topic.updateMany({
      where: { trackId: { in: [...fx.trackIds] } },
      data: { parentId: null },
    });
  }
  await fx.cleanup();
  await h.close();
});

const distinct = (count: number): string =>
  Array.from({ length: count }, (_, i) => `{{c${i + 1}::a}}`).join(' ');
const variants = (c: { items: Array<{ variant: string }> }): string[] =>
  c.items.map((i) => i.variant).sort();
const HUGE = '{{c1000000000000000000000::x}}';

async function timedReq(
  p: () => Promise<LightMyRequestResponse>,
): Promise<{ res: LightMyRequestResponse; ms: number }> {
  const t0 = performance.now();
  const res = await p();
  return { res, ms: performance.now() - t0 };
}

describe('cloze: limite de 100 números distintos', () => {
  it('POST com 101 distintos → 400 e nada é criado', async () => {
    const marker = `${fx.sfx} ${randomUUID()}`;
    const res = await fx.postCard({ type: 'cloze', frontMd: `${marker} ${distinct(101)}` });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.body).toContain('too_many_cloze_deletions');
    expect(await h.prisma.card.count({ where: { frontMd: { contains: marker } } })).toBe(0);
  });

  it('PATCH de cloze existente para 101 distintos → 400 too_many_cloze_deletions e o card fica igual', async () => {
    const frontMd = `${fx.sfx} {{c1::a}} {{c2::b}}`;
    const c = await fx.createCard({ type: 'cloze', frontMd });
    const res = await h.api('PATCH', `/cards/${c.id}`, {
      frontMd: `${fx.sfx} ${distinct(101)}`,
    });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ error: 'too_many_cloze_deletions' });
    const after = await fx.getCard(c.id);
    expect(after.frontMd).toBe(frontMd);
    expect(variants(after)).toEqual(['c1', 'c2']);
    const active = await h.prisma.reviewItem.count({ where: { cardId: c.id, deletedAt: null } });
    expect(active).toBe(2);
  });

  it('POST com exatamente 100 distintos → 201 com 100 itens c1..c100', async () => {
    const res = await fx.postCard({ type: 'cloze', frontMd: `${fx.sfx} ${distinct(100)}` });
    expect(res.statusCode, res.body).toBe(201);
    const c = await fx.getCard((res.json() as { id: string }).id);
    const expected = Array.from({ length: 100 }, (_, i) => `c${i + 1}`).sort();
    expect(variants(c)).toEqual(expected);
  });
});

describe('cloze: N fora de 1..999', () => {
  it('POST só com {{c10^21::x}} → 400 cloze_without_deletions', async () => {
    const marker = `${fx.sfx} ${randomUUID()}`;
    const res = await fx.postCard({ type: 'cloze', frontMd: `${marker} ${HUGE}` });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.body).toContain('cloze_without_deletions');
    expect(await h.prisma.card.count({ where: { frontMd: { contains: marker } } })).toBe(0);
  });

  it('PATCH só com {{c10^21::x}} → 400 cloze_without_deletions e nada muda', async () => {
    const frontMd = `${fx.sfx} {{c1::a}}`;
    const c = await fx.createCard({ type: 'cloze', frontMd });
    const res = await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} ${HUGE}` });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.body).toContain('cloze_without_deletions');
    const after = await fx.getCard(c.id);
    expect(after.frontMd).toBe(frontMd);
    expect(variants(after)).toEqual(['c1']);
  });

  async function expectReadsOk(c: CardDetail): Promise<void> {
    expect(variants(c)).toEqual(['c1']);
    for (const url of ['/cards', `/cards?tag=${fx.tag('x')}`, '/review/queue', `/cards/${c.id}`]) {
      const r = await h.api('GET', url);
      expect(r.statusCode, `${url}: ${r.body}`).toBe(200);
    }
  }

  it('POST misturado com {{c1::ok}} → 201 com UM item (c1); leituras continuam 200', async () => {
    const res = await fx.postCard({
      type: 'cloze',
      frontMd: `${fx.sfx} ${HUGE} {{c1::ok}}`,
      tags: [fx.tag('x')],
    });
    expect(res.statusCode, res.body).toBe(201);
    await expectReadsOk(await fx.getCard((res.json() as { id: string }).id));
  });

  it('PATCH misturado com {{c1::ok}} → 200 com UM item ativo (c1); leituras continuam 200', async () => {
    const c = await fx.createCard({
      type: 'cloze',
      frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}`,
      tags: [fx.tag('x')],
    });
    const res = await h.api('PATCH', `/cards/${c.id}`, {
      frontMd: `${fx.sfx} ${HUGE} {{c1::ok}}`,
    });
    expect(res.statusCode, res.body).toBe(200);
    const active = await h.prisma.reviewItem.findMany({
      where: { cardId: c.id, deletedAt: null },
      select: { variant: true },
    });
    expect(active.map((i) => i.variant)).toEqual(['c1']);
    await expectReadsOk(await fx.getCard(c.id));
  });
});

describe('cloze: entrada adversarial não trava o servidor', () => {
  it("POST com '{{c1::'.repeat(3333) responde em < 2 s e /health concorrente em < 1 s", async () => {
    const frontMd = '{{c1::'.repeat(3333);
    expect(frontMd.length).toBeLessThanOrEqual(20_000);
    const post = timedReq(() => fx.postCard({ type: 'cloze', frontMd }));
    const health = timedReq(() => h.app.inject({ method: 'GET', url: '/health' }));
    const [p, hl] = await Promise.all([post, health]);
    expect(p.ms).toBeLessThan(2_000);
    expect(p.res.statusCode).toBeLessThan(500);
    if (p.res.statusCode === 400) expect(p.res.body).toContain('cloze_without_deletions');
    expect(hl.ms).toBeLessThan(1_000);
    expect(hl.res.statusCode).toBe(200);
  }, 30_000);
});

describe('paginação: teto de page', () => {
  it.each(['/notes?page=10001', '/cards?page=10001', '/search?q=ab&page=10001'])(
    '%s → 400',
    async (url) => {
      const r = await h.api('GET', url);
      expect(r.statusCode, r.body).toBe(400);
    },
  );

  it.each(['/notes?page=10000', '/cards?page=10000', '/search?q=ab&page=10000'])(
    '%s → 200 com lista vazia',
    async (url) => {
      const r = await h.api('GET', url);
      expect(r.statusCode, r.body).toBe(200);
      expect((r.json() as { items: unknown[] }).items).toEqual([]);
    },
  );

  it('page=9007199254740991 → 400', async () => {
    expect((await h.api('GET', '/notes?page=9007199254740991')).statusCode).toBe(400);
  });
});

describe('mascaramento de 5xx', () => {
  let app: FastifyInstance | undefined;
  const boomPath = `/__boom_${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    app = await buildApp(config);
    await app.register(
      async (s) => {
        s.get(boomPath, { config: { public: true } }, async () => {
          throw new Error(
            'Invalid `tx.x.create()` invocation in /app/dist/foo.js:12 secret-detail',
          );
        });
      },
      { prefix: '/api/v1' },
    );
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('erro inesperado → 500 {error:"internal_error"} sem detalhe interno', async () => {
    const r = await app!.inject({ method: 'GET', url: `/api/v1${boomPath}` });
    expect(r.statusCode).toBe(500);
    expect(r.json()).toMatchObject({ error: 'internal_error' });
    expect(r.body).not.toContain('secret-detail');
    expect(r.body).not.toContain('invocation');
    expect(r.body).not.toContain('/app/dist');
  });

  it('erro de validação (400) continua trazendo message', async () => {
    const r = await h.api('GET', '/notes?page=0');
    expect(r.statusCode).toBe(400);
    const body = r.json() as { error?: unknown; message?: unknown };
    expect(typeof body.error).toBe('string');
    expect(typeof body.message).toBe('string');
    expect((body.message as string).length).toBeGreaterThan(0);
  });

  it('rota inexistente sob /api/v1 continua 404', async () => {
    const r = await h.api('GET', `/rota-que-nao-existe-${randomUUID()}`);
    expect(r.statusCode).toBe(404);
    expect(r.body).not.toContain('internal_error');
  });
});

describe('árvore de temas: sem ciclo sob concorrência', () => {
  let trackId = '';

  beforeAll(async () => {
    trackId = await fx.mkTrack();
  });

  async function topicsOf(id: string): Promise<Topic[]> {
    const r = await h.api('GET', `/tracks/${id}/topics`);
    expect(r.statusCode).toBe(200);
    return (r.json() as { items: unknown[] }).items.map((t) => topicSchema.parse(t));
  }

  function expectAcyclic(topics: Topic[]): void {
    const byId = new Map(topics.map((t) => [t.id.toLowerCase(), t]));
    for (const t of topics) {
      const seen = new Set<string>();
      let cur: string | null = t.id.toLowerCase();
      while (cur !== null) {
        expect(seen.has(cur), `ciclo a partir de ${t.id}`).toBe(false);
        seen.add(cur);
        const parent: string | null | undefined = byId.get(cur)?.parentId;
        cur = parent ? parent.toLowerCase() : null;
      }
    }
  }

  it('sequencial: A→B e depois B→A → 400 invalid_parent', async () => {
    const a = await fx.mkTopic(trackId);
    const b = await fx.mkTopic(trackId);
    const r1 = await h.api('PATCH', `/topics/${a}`, { parentId: b });
    expect(r1.statusCode, r1.body).toBe(200);
    const r2 = await h.api('PATCH', `/topics/${b}`, { parentId: a });
    expect(r2.statusCode, r2.body).toBe(400);
    expect(r2.json()).toMatchObject({ error: 'invalid_parent' });
    expectAcyclic(await topicsOf(trackId));
  });

  it('concorrente: PATCH A→B e B→A ao mesmo tempo, 15 rodadas, nunca ambos 200 nem ciclo', async () => {
    for (let round = 0; round < 15; round++) {
      const a = await fx.mkTopic(trackId);
      const b = await fx.mkTopic(trackId);
      const res = await Promise.all([
        h.api('PATCH', `/topics/${a}`, { parentId: b }),
        h.api('PATCH', `/topics/${b}`, { parentId: a }),
      ]);
      const codes = res.map((r) => r.statusCode);
      expect(codes, `rodada ${round}`).not.toEqual([200, 200]);
      for (const r of res) {
        expect(r.statusCode, `rodada ${round}: ${r.body}`).toBeLessThan(500);
        if (r.statusCode === 200) continue;
        expect([400, 409], `rodada ${round}: ${r.body}`).toContain(r.statusCode);
        const err = (r.json() as { error?: string }).error;
        expect(err).toBe(r.statusCode === 400 ? 'invalid_parent' : 'topic_conflict');
      }

      expectAcyclic(await topicsOf(trackId));

      for (const url of [`/notes?topicId=${a}`, `/cards?topicId=${a}`]) {
        const { res: r, ms } = await timedReq(() => h.api('GET', url));
        expect(r.statusCode, `rodada ${round} ${url}: ${r.body}`).toBe(200);
        expect(ms, `rodada ${round} ${url}`).toBeLessThan(2_000);
      }
    }
  }, 120_000);
});

describe('cards: DELETE concorrente com PATCH', () => {
  it('nunca deixa review_items ativos num card deletado; sem 5xx (10 rodadas)', async () => {
    for (let round = 0; round < 10; round++) {
      const c = await fx.createCard({
        type: 'cloze',
        frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}`,
      });
      const [del, patch] = await Promise.all([
        h.api('DELETE', `/cards/${c.id}`),
        h.api('PATCH', `/cards/${c.id}`, {
          frontMd: `${fx.sfx} {{c1::a}} {{c3::c}} {{c4::d}}`,
        }),
      ]);
      expect([204, 404], `rodada ${round} DELETE: ${del.body}`).toContain(del.statusCode);
      expect([200, 404], `rodada ${round} PATCH: ${patch.body}`).toContain(patch.statusCode);

      const card = await h.prisma.card.findUnique({
        where: { id: c.id },
        select: { deletedAt: true },
      });
      expect(card).not.toBeNull();
      if (card!.deletedAt !== null) {
        const active = await h.prisma.reviewItem.count({
          where: { cardId: c.id, deletedAt: null },
        });
        expect(active, `rodada ${round}: itens ativos em card deletado`).toBe(0);
      }
    }
  }, 120_000);
});

describe('tags: ids em minúsculas', () => {
  const UUID_LOWER = /^[0-9a-f-]{36}$/;

  it('GET /tags sem q e com q contendo curinga escapado devolvem ids minúsculos', async () => {
    const name = `h_rd%-${fx.sfx}`;
    const n = await h.api('POST', '/notes', {
      title: `note ${fx.sfx} ${randomUUID()}`,
      bodyMd: 'corpo',
      topicIds: [],
      tags: [name],
    });
    expect(n.statusCode, n.body).toBe(201);
    fx.noteIds.add((n.json() as { id: string }).id);

    const all = await h.api('GET', '/tags');
    expect(all.statusCode).toBe(200);
    for (const t of (all.json() as { items: unknown[] }).items) {
      expect(tagSchema.parse(t).id).toMatch(UUID_LOWER);
    }

    const q = await h.api('GET', `/tags?q=${encodeURIComponent(name)}`);
    expect(q.statusCode).toBe(200);
    const items = (q.json() as { items: unknown[] }).items.map((t) => tagSchema.parse(t));
    const mine = items.filter((t) => t.name === name);
    expect(mine).toHaveLength(1);
    for (const t of items) expect(t.id).toMatch(UUID_LOWER);
  });
});
