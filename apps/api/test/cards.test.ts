import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cardDetailSchema, cardReviewsPageSchema, cardSummarySchema } from '@cortex/shared';
import type { CardDetail, CardSummary } from '@cortex/shared';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, qs } from './helpers/fixtures.js';

let h: Harness;
const fx = new Fixtures(() => h);
const tag = (b: string): string => fx.tag(b);

// Taxonomia de apoio: T(P > C), T2(X).
let trackT = '';
let trackT2 = '';
let topicP = '';
let topicC = '';
let topicX = '';

beforeAll(async () => {
  h = await setupHarness();
  trackT = await fx.mkTrack();
  trackT2 = await fx.mkTrack();
  topicP = await fx.mkTopic(trackT);
  topicC = await fx.mkTopic(trackT, topicP);
  topicX = await fx.mkTopic(trackT2);
});

afterAll(async () => {
  if (!h) return;
  await fx.cleanup();
  await h.close();
});

interface Page {
  items: CardSummary[];
  raw: Array<Record<string, unknown>>;
  page: number;
  pageSize: number;
  total: number;
}

async function listCards(params: Record<string, string | number | undefined>): Promise<Page> {
  const res = await h.api('GET', `/cards${qs(params)}`);
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as {
    items: Array<Record<string, unknown>>;
    page: number;
    pageSize: number;
    total: number;
  };
  return {
    items: body.items.map((i) => cardSummarySchema.parse(i)),
    raw: body.items,
    page: body.page,
    pageSize: body.pageSize,
    total: body.total,
  };
}

const ids = (p: Page): string[] => p.items.map((i) => i.id);
const sorted = (a: string[]): string[] => [...a].sort();
const variants = (c: { items: Array<{ variant: string }> }): string[] =>
  sorted(c.items.map((i) => i.variant));

async function action(id: string, name: string): Promise<CardDetail> {
  const res = await h.api('POST', `/cards/${id}/${name}`);
  expect(res.statusCode, res.body).toBe(200);
  return fx.getCard(id);
}

async function answer(itemId: string, rating: number, responseMs = 1000): Promise<void> {
  const res = await h.api('POST', `/review/items/${itemId}/answer`, { rating, responseMs });
  expect(res.statusCode, res.body).toBe(200);
}

describe('401 sem cookie (cards)', () => {
  const id = randomUUID();
  it.each([
    ['GET', '/cards', undefined],
    ['GET', `/cards/${id}`, undefined],
    ['POST', '/cards', { type: 'basic', frontMd: 'x', backMd: 'y' }],
    ['PATCH', `/cards/${id}`, { frontMd: 'x' }],
    ['DELETE', `/cards/${id}`, undefined],
    ['POST', `/cards/${id}/suspend`, undefined],
    ['POST', `/cards/${id}/unsuspend`, undefined],
    ['POST', `/cards/${id}/archive`, undefined],
    ['POST', `/cards/${id}/unarchive`, undefined],
    ['POST', `/cards/${id}/reset`, undefined],
    ['GET', `/cards/${id}/reviews`, undefined],
  ] as const)('%s %s', async (method, url, payload) => {
    const res = await h.anon(method, url, payload);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('GET /cards/:id sem cookie não vaza o conteúdo', async () => {
    const c = await fx.createCard({ frontMd: `segredo ${fx.sfx}` });
    const res = await h.anon('GET', `/cards/${c.id}`);
    expect(res.statusCode).toBe(401);
    expect(res.body).not.toContain('segredo');
  });

  it('POST /cards sem cookie não cria', async () => {
    const marker = `anon ${fx.sfx} ${randomUUID()}`;
    const res = await h.anon('POST', '/cards', { type: 'basic', frontMd: marker, backMd: 'y' });
    expect(res.statusCode).toBe(401);
    expect(await h.prisma.card.count({ where: { frontMd: marker } })).toBe(0);
  });
});

describe('POST /cards: variantes', () => {
  it('basic → 201 e exatamente 1 item fwd em state new', async () => {
    const before = Date.now();
    const c = await fx.createCard({ type: 'basic', backMd: 'resposta' });
    expect(c.type).toBe('basic');
    expect(c.items).toHaveLength(1);
    expect(c.items[0]!.variant).toBe('fwd');
    expect(c.items[0]!.state).toBe('new');
    // Invariante: item new tem next_review = instante de criação.
    const nr = Date.parse(c.items[0]!.nextReview);
    expect(nr).toBeGreaterThanOrEqual(before - 60_000);
    expect(nr).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it('reversible → itens fwd e rev, ambos new', async () => {
    const c = await fx.createCard({ type: 'reversible', backMd: 'verso' });
    expect(variants(c)).toEqual(['fwd', 'rev']);
    for (const i of c.items) expect(i.state).toBe('new');
    expect(new Set(c.items.map((i) => i.id)).size).toBe(2);
  });

  it('cloze com {{c1::..}} e {{c2::..::dica}} → itens c1 e c2', async () => {
    const c = await fx.createCard({
      type: 'cloze',
      frontMd: `${fx.sfx} A capital é {{c1::Brasília}} e o rio é {{c2::Paraná::rio}}.`,
      backMd: '',
    });
    expect(variants(c)).toEqual(['c1', 'c2']);
    expect(c.backMd).toBe('');
  });

  it('cloze com cN repetido e números esparsos → um item por N distinto', async () => {
    const c = await fx.createCard({
      type: 'cloze',
      frontMd: `${fx.sfx} {{c1::a}} {{c1::b}} {{c3::c}}`,
      backMd: 'extra',
    });
    expect(variants(c)).toEqual(['c1', 'c3']);
  });

  it('cloze sem lacuna → 400 cloze_without_deletions e nada é criado', async () => {
    const marker = `sem lacuna ${fx.sfx} ${randomUUID()}`;
    const res = await fx.postCard({ type: 'cloze', frontMd: marker, backMd: '' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('cloze_without_deletions');
    expect(await h.prisma.card.count({ where: { frontMd: marker } })).toBe(0);
  });

  it.each([
    ['reversible com back vazio', { type: 'reversible', frontMd: 'f', backMd: '' }],
    ['reversible com back só espaços', { type: 'reversible', frontMd: 'f', backMd: '   ' }],
    ['reversible com front vazio', { type: 'reversible', frontMd: '', backMd: 'b' }],
    ['reversible sem backMd', { type: 'reversible', frontMd: 'f' }],
    ['basic sem frontMd', { type: 'basic', backMd: 'b' }],
    ['basic com frontMd vazio', { type: 'basic', frontMd: '', backMd: 'b' }],
    ['basic com frontMd só espaços', { type: 'basic', frontMd: '  \n ', backMd: 'b' }],
    ['sem type', { frontMd: 'f', backMd: 'b' }],
    ['type inválido', { type: 'occlusion', frontMd: 'f', backMd: 'b' }],
    [
      'frontMd acima do máximo do schema (100_000)',
      { type: 'basic', frontMd: 'x'.repeat(100_001), backMd: 'b' },
    ],
    [
      'backMd acima do máximo do schema',
      { type: 'basic', frontMd: 'f', backMd: 'x'.repeat(100_001) },
    ],
    ['frontMd não-string', { type: 'basic', frontMd: 123, backMd: 'b' }],
    ['noteId malformado', { type: 'basic', frontMd: 'f', backMd: 'b', noteId: 'abc' }],
    ['topicId malformado', { type: 'basic', frontMd: 'f', backMd: 'b', topicId: 'abc' }],
    ['tag vazia', { type: 'basic', frontMd: 'f', backMd: 'b', tags: ['  '] }],
    ['tag > 64', { type: 'basic', frontMd: 'f', backMd: 'b', tags: ['t'.repeat(65)] }],
    [
      '21 tags',
      {
        type: 'basic',
        frontMd: 'f',
        backMd: 'b',
        tags: Array.from({ length: 21 }, (_, i) => `t${i}`),
      },
    ],
  ])('400: %s', async (_l, payload) => {
    const res = await fx.postCard(payload as Record<string, unknown>);
    expect(res.statusCode).toBe(400);
  });

  it('400 de reversible com lado vazio não cria nada', async () => {
    const marker = `rev vazio ${fx.sfx} ${randomUUID()}`;
    const res = await fx.postCard({ type: 'reversible', frontMd: marker, backMd: '' });
    expect(res.statusCode).toBe(400);
    expect(await h.prisma.card.count({ where: { frontMd: marker } })).toBe(0);
  });

  it('noteId/topicId inexistentes (uuid válido) → 4xx, não 5xx', async () => {
    const r1 = await fx.postCard({
      type: 'basic',
      frontMd: `${fx.sfx} n`,
      backMd: 'b',
      noteId: randomUUID(),
    });
    expect(r1.statusCode).toBeGreaterThanOrEqual(400);
    expect(r1.statusCode).toBeLessThan(500);
    const r2 = await fx.postCard({
      type: 'basic',
      frontMd: `${fx.sfx} t`,
      backMd: 'b',
      topicId: randomUUID(),
    });
    expect(r2.statusCode).toBeGreaterThanOrEqual(400);
    expect(r2.statusCode).toBeLessThan(500);
  });
});

describe('GET /cards/:id', () => {
  it('detalhe completo: frontMd, backMd, items, tags normalizadas, noteId/topicId, datas ISO', async () => {
    const note = await fx.createNote();
    const frontMd = `# Pergunta ${fx.sfx}\n\nO que é **SM-2**?`;
    const created = await fx.createCard({
      type: 'basic',
      frontMd,
      backMd: 'Um algoritmo de _repetição espaçada_.',
      noteId: note.id,
      topicId: topicC,
      tags: [` ${tag('Alg').toUpperCase()} `, tag('alg'), tag('sm2')],
    });
    const res = await h.api('GET', `/cards/${created.id}`);
    expect(res.statusCode).toBe(200);
    const c = cardDetailSchema.parse(res.json());
    expect(c.id).toBe(created.id);
    expect(c.frontMd).toBe(frontMd);
    expect(c.backMd).toBe('Um algoritmo de _repetição espaçada_.');
    expect(c.noteId).toBe(note.id);
    expect(c.topicId).toBe(topicC);
    expect(sorted(c.tags)).toEqual(sorted([tag('alg'), tag('sm2')]));
    expect(c.items.map((i) => i.state)).toEqual(['new']);
    expectIso(c.createdAt);
    expectIso(c.updatedAt);
    expectIso(c.items[0]!.nextReview);
  });

  it('preview: sem markdown e ≤ 200 chars, mesmo com front longo', async () => {
    const frontMd =
      `# Título ${fx.sfx}\n\nTexto com **negrito**, _itálico_, \`código\` e [link](https://exemplo.com).\n\n` +
      'palavra '.repeat(200);
    const c = await fx.createCard({ frontMd });
    expect(c.preview.length).toBeGreaterThan(0);
    expect(c.preview.length).toBeLessThanOrEqual(200);
    expect(c.preview).toContain('Título');
    expect(c.preview).toContain('negrito');
    expect(c.preview).not.toContain('**');
    expect(c.preview).not.toContain('`');
    expect(c.preview).not.toContain('](');
    expect(c.preview).not.toMatch(/^#/);
    expect(c.preview).not.toContain('https://exemplo.com');
  });

  it('noteId/topicId ausentes → null', async () => {
    const c = await fx.createCard();
    expect(c.noteId).toBeNull();
    expect(c.topicId).toBeNull();
    expect(c.tags).toEqual([]);
  });

  it('404 inexistente; 400 malformado', async () => {
    const r = await h.api('GET', `/cards/${randomUUID()}`);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
    expect((await h.api('GET', '/cards/abc')).statusCode).toBe(400);
  });
});

describe('GET /cards (lista e filtros)', () => {
  const fTag = tag('lista');
  let cBasicC: CardDetail; // basic, tema C (subtema de P)
  let cRevP: CardDetail; // reversible, tema P
  let cClozeX: CardDetail; // cloze, tema X (trilha T2)
  let cNone: CardDetail; // basic, sem tema, ligado à nota
  let noteId = '';

  beforeAll(async () => {
    noteId = (await fx.createNote()).id;
    cBasicC = await fx.createCard({ type: 'basic', topicId: topicC, tags: [fTag, tag('so-c')] });
    cRevP = await fx.createCard({ type: 'reversible', backMd: 'b', topicId: topicP, tags: [fTag] });
    cClozeX = await fx.createCard({
      type: 'cloze',
      frontMd: `${fx.sfx} {{c1::x}}`,
      topicId: topicX,
      tags: [fTag],
    });
    cNone = await fx.createCard({ type: 'basic', noteId, tags: [fTag] });
  });

  it('itens têm shape de CardSummary e nunca trazem frontMd/backMd', async () => {
    const p = await listCards({ tag: fTag, pageSize: 100 });
    expect(p.items.length).toBe(4);
    for (const raw of p.raw) {
      expect(raw).not.toHaveProperty('frontMd');
      expect(raw).not.toHaveProperty('backMd');
      expect(raw).not.toHaveProperty('front_md');
      expect(raw).not.toHaveProperty('back_md');
      expectIso(raw.createdAt);
    }
    const rev = p.items.find((i) => i.id === cRevP.id)!;
    expect(variants(rev)).toEqual(['fwd', 'rev']);
    expect(rev.type).toBe('reversible');
    expect(rev.topicId).toBe(topicP);
    expect(rev.preview).toBe(cRevP.preview);
    expect(rev.tags).toEqual([fTag]);
  });

  it('defaults: page 1, pageSize 20; total coerente', async () => {
    const p = await listCards({});
    expect(p.page).toBe(1);
    expect(p.pageSize).toBe(20);
    expect(p.items.length).toBeLessThanOrEqual(20);
    expect(p.total).toBeGreaterThanOrEqual(p.items.length);
  });

  it('filtro tag', async () => {
    expect(sorted(ids(await listCards({ tag: fTag, pageSize: 100 })))).toEqual(
      sorted([cBasicC.id, cRevP.id, cClozeX.id, cNone.id]),
    );
    const only = await listCards({ tag: tag('so-c') });
    expect(ids(only)).toEqual([cBasicC.id]);
    expect(only.total).toBe(1);
    const none = await listCards({ tag: tag('nunca') });
    expect(none.items).toEqual([]);
    expect(none.total).toBe(0);
  });

  it('filtro tag é normalizado (caixa)', async () => {
    const p = await listCards({ tag: tag('SO-C').toUpperCase() });
    expect(ids(p)).toEqual([cBasicC.id]);
  });

  it('filtro type', async () => {
    expect(sorted(ids(await listCards({ tag: fTag, type: 'basic', pageSize: 100 })))).toEqual(
      sorted([cBasicC.id, cNone.id]),
    );
    expect(ids(await listCards({ tag: fTag, type: 'reversible' }))).toEqual([cRevP.id]);
    expect(ids(await listCards({ tag: fTag, type: 'cloze' }))).toEqual([cClozeX.id]);
  });

  it('filtro noteId', async () => {
    const p = await listCards({ noteId });
    expect(ids(p)).toEqual([cNone.id]);
    expect(p.total).toBe(1);
  });

  it('filtro topicId inclui a subárvore; pelo subtema não inclui o pai', async () => {
    // Outros testes do arquivo também criam cards nestes temas: afirma inclusão/exclusão, não igualdade.
    const inP = ids(await listCards({ topicId: topicP, pageSize: 100 }));
    expect(inP).toEqual(expect.arrayContaining([cBasicC.id, cRevP.id]));
    expect(inP).not.toContain(cClozeX.id);
    const inC = ids(await listCards({ topicId: topicC, pageSize: 100 }));
    expect(inC).toContain(cBasicC.id);
    expect(inC).not.toContain(cRevP.id);
    expect(inC).not.toContain(cClozeX.id);
    const inX = ids(await listCards({ topicId: topicX, pageSize: 100 }));
    expect(inX).toContain(cClozeX.id);
    expect(inX).not.toContain(cBasicC.id);
    expect(inX).not.toContain(cRevP.id);
  });

  it('filtro trackId', async () => {
    const inT = ids(await listCards({ trackId: trackT, pageSize: 100 }));
    expect(inT).toEqual(expect.arrayContaining([cBasicC.id, cRevP.id]));
    expect(inT).not.toContain(cClozeX.id);
    const inT2 = ids(await listCards({ trackId: trackT2, pageSize: 100 }));
    expect(inT2).toContain(cClozeX.id);
    expect(inT2).not.toContain(cBasicC.id);
    expect(inT2).not.toContain(cRevP.id);
  });

  it('filtro state: suspenso aparece em state=suspended e some de state=new', async () => {
    const t = tag('st');
    const a = await fx.createCard({ tags: [t] });
    const b = await fx.createCard({ tags: [t] });
    await action(b.id, 'suspend');
    expect(ids(await listCards({ tag: t, state: 'suspended' }))).toEqual([b.id]);
    expect(ids(await listCards({ tag: t, state: 'new' }))).toEqual([a.id]);
    expect(ids(await listCards({ tag: t, state: 'archived' }))).toEqual([]);
  });

  it('paginação pageSize=1 percorre sem repetir, total constante', async () => {
    const seen: string[] = [];
    for (let page = 1; page <= 4; page++) {
      const p = await listCards({ tag: fTag, pageSize: 1, page });
      expect(p.page).toBe(page);
      expect(p.pageSize).toBe(1);
      expect(p.total).toBe(4);
      expect(p.items).toHaveLength(1);
      seen.push(p.items[0]!.id);
    }
    expect(sorted(seen)).toEqual(sorted([cBasicC.id, cRevP.id, cClozeX.id, cNone.id]));
    const p5 = await listCards({ tag: fTag, pageSize: 1, page: 5 });
    expect(p5.items).toEqual([]);
    expect(p5.total).toBe(4);
  });

  it.each([
    ['pageSize=101', 'pageSize=101'],
    ['pageSize=0', 'pageSize=0'],
    ['page=0', 'page=0'],
    ['type inválido', 'type=foo'],
    ['state inválido', 'state=foo'],
    ['noteId malformado', 'noteId=abc'],
    ['topicId malformado', 'topicId=abc'],
    ['trackId malformado', 'trackId=abc'],
    ['tag > 64', `tag=${'t'.repeat(65)}`],
  ])('400: %s', async (_l, q) => {
    expect((await h.api('GET', `/cards?${q}`)).statusCode).toBe(400);
  });
});

describe('PATCH /cards/:id', () => {
  it('cloze: remover c2 deleta o item; c2 voltando reativa o MESMO item; c3 novo cria item', async () => {
    const t = tag('clz');
    const c = await fx.createCard({
      type: 'cloze',
      frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}`,
      tags: [t],
    });
    const c2Id = c.items.find((i) => i.variant === 'c2')!.id;
    const c1Id = c.items.find((i) => i.variant === 'c1')!.id;

    let res = await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} {{c1::a}} b` });
    expect(res.statusCode, res.body).toBe(200);
    let after = await fx.getCard(c.id);
    expect(variants(after)).toEqual(['c1']);
    expect(after.items[0]!.id).toBe(c1Id);
    const rowC2 = await h.prisma.reviewItem.findUnique({ where: { id: c2Id } });
    expect(rowC2).not.toBeNull();
    expect(rowC2!.deletedAt).not.toBeNull();
    // e sai da lista também
    const listed = (await listCards({ tag: t })).items;
    expect(listed).toHaveLength(1);
    expect(variants(listed[0]!)).toEqual(['c1']);

    res = await h.api('PATCH', `/cards/${c.id}`, {
      frontMd: `${fx.sfx} {{c1::a}} {{c2::b}} {{c3::z}}`,
    });
    expect(res.statusCode, res.body).toBe(200);
    after = await fx.getCard(c.id);
    expect(variants(after)).toEqual(['c1', 'c2', 'c3']);
    expect(after.items.find((i) => i.variant === 'c2')!.id).toBe(c2Id);
    expect(after.items.find((i) => i.variant === 'c1')!.id).toBe(c1Id);
    const reactivated = await h.prisma.reviewItem.findUnique({ where: { id: c2Id } });
    expect(reactivated!.deletedAt).toBeNull();
    // unique(card_id, variant): nunca duplica a linha
    expect(await h.prisma.reviewItem.count({ where: { cardId: c.id, variant: 'c2' } })).toBe(1);
  });

  it('cloze: reativação preserva o estado SM-2 do item revisado', async () => {
    const c = await fx.createCard({ type: 'cloze', frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    const c2Id = c.items.find((i) => i.variant === 'c2')!.id;
    await answer(c2Id, 4);
    await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} {{c1::a}}` });
    await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    const row = await h.prisma.reviewItem.findUnique({ where: { id: c2Id } });
    expect(row!.deletedAt).toBeNull();
    expect(row!.repetitions).toBe(1);
    expect(row!.lastReviewedAt).not.toBeNull();
  });

  it('cloze: PATCH deixando sem lacunas → 400 cloze_without_deletions e nada muda', async () => {
    const frontMd = `${fx.sfx} {{c1::a}}`;
    const c = await fx.createCard({ type: 'cloze', frontMd });
    const res = await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} sem nada` });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('cloze_without_deletions');
    const after = await fx.getCard(c.id);
    expect(after.frontMd).toBe(frontMd);
    expect(variants(after)).toEqual(['c1']);
  });

  it('PATCH com type diferente → 400 type_immutable e o tipo não muda', async () => {
    const c = await fx.createCard({ type: 'basic' });
    const res = await h.api('PATCH', `/cards/${c.id}`, { type: 'reversible' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'type_immutable' });
    const after = await fx.getCard(c.id);
    expect(after.type).toBe('basic');
    expect(variants(after)).toEqual(['fwd']);
  });

  it('PATCH com type igual ao atual é aceito (idempotente); só tipo diferente dá 400', async () => {
    const c = await fx.createCard({ type: 'basic' });
    const res = await h.api('PATCH', `/cards/${c.id}`, {
      type: 'basic',
      frontMd: `${fx.sfx} mudou`,
    });
    expect(res.statusCode).toBe(200);
    expect((await fx.getCard(c.id)).frontMd).toBe(`${fx.sfx} mudou`);
  });

  it('reversible: PATCH com backMd vazio → 400 (revalidado contra o tipo existente)', async () => {
    const c = await fx.createCard({ type: 'reversible', backMd: 'verso' });
    const res = await h.api('PATCH', `/cards/${c.id}`, { backMd: '  ' });
    expect(res.statusCode).toBe(400);
    expect((await fx.getCard(c.id)).backMd).toBe('verso');
  });

  it('basic: PATCH com frontMd vazio → 400', async () => {
    const c = await fx.createCard();
    expect((await h.api('PATCH', `/cards/${c.id}`, { frontMd: '' })).statusCode).toBe(400);
  });

  it('PATCH de frontMd atualiza o conteúdo e o preview; parcial preserva o resto', async () => {
    const c = await fx.createCard({ backMd: 'verso fixo', tags: [tag('fica')], topicId: topicP });
    const novo = `Novo **texto** ${fx.sfx}`;
    const res = await h.api('PATCH', `/cards/${c.id}`, { frontMd: novo });
    expect(res.statusCode, res.body).toBe(200);
    const after = await fx.getCard(c.id);
    expect(after.frontMd).toBe(novo);
    expect(after.preview).toContain('texto');
    expect(after.preview).not.toContain('**');
    expect(after.backMd).toBe('verso fixo');
    expect(after.tags).toEqual([tag('fica')]);
    expect(after.topicId).toBe(topicP);
    expect(after.items.map((i) => i.id)).toEqual(c.items.map((i) => i.id));
    expect(after.createdAt).toBe(c.createdAt);
  });

  it('PATCH de tags substitui o conjunto; [] limpa', async () => {
    const c = await fx.createCard({ tags: [tag('a'), tag('b')] });
    let res = await h.api('PATCH', `/cards/${c.id}`, { tags: [tag('B'), tag('c')] });
    expect(res.statusCode).toBe(200);
    expect(sorted((await fx.getCard(c.id)).tags)).toEqual(sorted([tag('b'), tag('c')]));
    expect(ids(await listCards({ tag: tag('a') }))).not.toContain(c.id);
    expect(ids(await listCards({ tag: tag('c') }))).toContain(c.id);
    res = await h.api('PATCH', `/cards/${c.id}`, { tags: [] });
    expect(res.statusCode).toBe(200);
    expect((await fx.getCard(c.id)).tags).toEqual([]);
  });

  it('PATCH topicId null desvincula o tema', async () => {
    const c = await fx.createCard({ topicId: topicC });
    expect((await h.api('PATCH', `/cards/${c.id}`, { topicId: null })).statusCode).toBe(200);
    expect((await fx.getCard(c.id)).topicId).toBeNull();
  });

  it('404 inexistente; 400 malformado', async () => {
    expect((await h.api('PATCH', `/cards/${randomUUID()}`, { frontMd: 'x' })).statusCode).toBe(404);
    expect((await h.api('PATCH', '/cards/abc', { frontMd: 'x' })).statusCode).toBe(400);
  });
});

describe('DELETE /cards/:id (soft delete)', () => {
  it('204; GET 404; some da lista; card e itens com deletedAt', async () => {
    const t = tag('del');
    const keep = await fx.createCard({ tags: [t] });
    const gone = await fx.createCard({ type: 'reversible', backMd: 'b', tags: [t] });
    expect((await listCards({ tag: t })).total).toBe(2);

    const res = await h.api('DELETE', `/cards/${gone.id}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const g = await h.api('GET', `/cards/${gone.id}`);
    expect(g.statusCode).toBe(404);
    expect(g.json()).toMatchObject({ error: 'not_found' });

    const after = await listCards({ tag: t });
    expect(ids(after)).toEqual([keep.id]);
    expect(after.total).toBe(1);

    const row = await h.prisma.card.findUnique({ where: { id: gone.id } });
    expect(row!.deletedAt).not.toBeNull();
    const items = await fx.itemsOf(gone.id);
    expect(items).toHaveLength(2);
    for (const i of items) expect(i.deletedAt).not.toBeNull();
    // o card mantido não foi afetado
    for (const i of await fx.itemsOf(keep.id)) expect(i.deletedAt).toBeNull();
  });

  it('card apagado: PATCH, DELETE e ações → 404', async () => {
    const c = await fx.createCard();
    expect((await h.api('DELETE', `/cards/${c.id}`)).statusCode).toBe(204);
    expect((await h.api('PATCH', `/cards/${c.id}`, { frontMd: 'x' })).statusCode).toBe(404);
    expect((await h.api('DELETE', `/cards/${c.id}`)).statusCode).toBe(404);
    expect((await h.api('POST', `/cards/${c.id}/unsuspend`)).statusCode).toBe(404);
    expect((await h.api('POST', `/cards/${c.id}/reset`)).statusCode).toBe(404);
  });

  it('404 inexistente; 400 malformado', async () => {
    expect((await h.api('DELETE', `/cards/${randomUUID()}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/cards/abc')).statusCode).toBe(400);
  });
});

describe('Ações: suspend/unsuspend/archive/unarchive/reset', () => {
  it('suspend → todos os itens suspended; unsuspend de card nunca revisado → new', async () => {
    const c = await fx.createCard({ type: 'reversible', backMd: 'b' });
    const res = await h.api('POST', `/cards/${c.id}/suspend`);
    expect(res.statusCode).toBe(200);
    // resposta é um Card com items já atualizados
    const body = res.json() as { id: string; items: Array<{ state: string }> };
    expect(body.id).toBe(c.id);
    expect(body.items.map((i) => i.state)).toEqual(['suspended', 'suspended']);

    const s = await fx.getCard(c.id);
    expect(s.items.map((i) => i.state)).toEqual(['suspended', 'suspended']);
    const u = await action(c.id, 'unsuspend');
    expect(u.items.map((i) => i.state)).toEqual(['new', 'new']);
  });

  it('unsuspend de item já revisado → review; o não revisado → new', async () => {
    const c = await fx.createCard({ type: 'reversible', backMd: 'b' });
    const fwd = c.items.find((i) => i.variant === 'fwd')!;
    await answer(fwd.id, 4);
    await action(c.id, 'suspend');
    const u = await action(c.id, 'unsuspend');
    expect(u.items.find((i) => i.variant === 'fwd')!.state).toBe('review');
    expect(u.items.find((i) => i.variant === 'rev')!.state).toBe('new');
  });

  it('archive → archived; unarchive → new (nunca revisado)', async () => {
    const c = await fx.createCard({ type: 'cloze', frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    const a = await action(c.id, 'archive');
    expect(a.items.map((i) => i.state)).toEqual(['archived', 'archived']);
    const u = await action(c.id, 'unarchive');
    expect(u.items.map((i) => i.state)).toEqual(['new', 'new']);
  });

  it('suspend não ressuscita variante cloze removida', async () => {
    const c = await fx.createCard({ type: 'cloze', frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    await h.api('PATCH', `/cards/${c.id}`, { frontMd: `${fx.sfx} {{c1::a}}` });
    await action(c.id, 'suspend');
    const u = await action(c.id, 'unsuspend');
    expect(variants(u)).toEqual(['c1']);
    const rows = await fx.itemsOf(c.id);
    expect(rows.find((r) => r.variant === 'c2')!.deletedAt).not.toBeNull();
  });

  it('reset de item revisado: state new, ease 2.5, interval 0, repetitions 0, nextReview ≈ agora; histórico preservado', async () => {
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    await answer(itemId, 5, 2222);
    const revised = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(revised.state).toBe('review');
    expect(revised.repetitions).toBe(1);

    const before = Date.now();
    const r = await action(c.id, 'reset');
    expect(r.items.map((i) => i.state)).toEqual(['new']);
    const row = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(row.state).toBe('new');
    expect(row.ease).toBe(2.5);
    expect(row.intervalDays).toBe(0);
    expect(row.repetitions).toBe(0);
    expect(row.nextReview.getTime()).toBeGreaterThanOrEqual(before - 60_000);
    expect(row.nextReview.getTime()).toBeLessThanOrEqual(Date.now() + 60_000);

    const hist = await h.api('GET', `/cards/${c.id}/reviews`);
    expect(hist.statusCode).toBe(200);
    const page = cardReviewsPageSchema.parse(hist.json());
    expect(page.total).toBe(1);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.rating).toBe(5);
    expect(page.items[0]!.responseMs).toBe(2222);
    expect(await h.prisma.cardReview.count({ where: { cardId: c.id } })).toBe(1);
  });

  it('ação desconhecida → 4xx', async () => {
    const c = await fx.createCard();
    const res = await h.api('POST', `/cards/${c.id}/explode`);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
  });

  it.each(['suspend', 'unsuspend', 'archive', 'unarchive', 'reset'])(
    '%s: 404 inexistente; 400 malformado',
    async (name) => {
      const r = await h.api('POST', `/cards/${randomUUID()}/${name}`);
      expect(r.statusCode).toBe(404);
      expect(r.json()).toMatchObject({ error: 'not_found' });
      expect((await h.api('POST', `/cards/abc/${name}`)).statusCode).toBe(400);
    },
  );
});

describe('GET /cards/:id/reviews', () => {
  it('card novo → página vazia', async () => {
    const c = await fx.createCard();
    const res = await h.api('GET', `/cards/${c.id}/reviews`);
    expect(res.statusCode).toBe(200);
    const p = cardReviewsPageSchema.parse(res.json());
    expect(p.items).toEqual([]);
    expect(p.total).toBe(0);
    expect(p.page).toBe(1);
  });

  it('404 inexistente; 400 malformado; page=0 → 400', async () => {
    expect((await h.api('GET', `/cards/${randomUUID()}/reviews`)).statusCode).toBe(404);
    expect((await h.api('GET', '/cards/abc/reviews')).statusCode).toBe(400);
    const c = await fx.createCard();
    expect((await h.api('GET', `/cards/${c.id}/reviews?page=0`)).statusCode).toBe(400);
  });
});
