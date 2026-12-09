import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { noteSchema, noteSummarySchema, tagSchema, topicSchema, trackSchema } from '@cortex/shared';
import type { Note, NoteSummary, Tag } from '@cortex/shared';
import { expectIso, setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
const noteIds = new Set<string>();
const tagNames = new Set<string>();
const trackIds = new Set<string>();

// Sufixo único do arquivo: toda tag criada aqui contém `sfx`, então dá para limpar só as nossas.
const sfx = randomUUID().slice(0, 8);
const tag = (base: string): string => `${base}-${sfx}`;

// Taxonomia de apoio: T(P > C), T2(X).
let trackT = '';
let trackT2 = '';
let topicP = '';
let topicC = '';
let topicX = '';

async function mkTrack(): Promise<string> {
  const res = await h.api('POST', '/tracks', { name: uniq('nt-track') });
  expect(res.statusCode).toBe(201);
  const t = trackSchema.parse(res.json());
  trackIds.add(t.id);
  return t.id;
}

async function mkTopic(trackId: string, parentId?: string): Promise<string> {
  const res = await h.api('POST', '/topics', { trackId, parentId, name: uniq('nt-topic') });
  expect([200, 201]).toContain(res.statusCode);
  return topicSchema.parse(res.json()).id;
}

beforeAll(async () => {
  h = await setupHarness();
  trackT = await mkTrack();
  trackT2 = await mkTrack();
  topicP = await mkTopic(trackT);
  topicC = await mkTopic(trackT, topicP);
  topicX = await mkTopic(trackT2);
});

afterAll(async () => {
  if (!h) return;
  // note_topics e note_tags caem por cascade.
  await h.prisma.note.deleteMany({ where: { id: { in: [...noteIds] } } });
  await h.prisma.tag.deleteMany({
    where: { OR: [{ name: { in: [...tagNames] } }, { name: { contains: sfx } }] },
  });
  for (const id of trackIds) {
    const res = await h.api('DELETE', `/tracks/${id}`);
    if (res.statusCode !== 204 && res.statusCode !== 404) {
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

interface NoteInput {
  title?: string;
  bodyMd?: string;
  topicIds?: string[];
  tags?: string[];
}

async function createNote(input: NoteInput = {}): Promise<Note> {
  const payload = { title: uniq('note'), bodyMd: '# corpo', topicIds: [], tags: [], ...input };
  for (const t of payload.tags) tagNames.add(t.trim().toLowerCase());
  const res = await h.api('POST', '/notes', payload);
  expect(res.statusCode).toBe(201);
  const note = noteSchema.parse(res.json());
  noteIds.add(note.id);
  return note;
}

async function getNote(id: string): Promise<Note> {
  const res = await h.api('GET', `/notes/${id}`);
  expect(res.statusCode).toBe(200);
  return noteSchema.parse(res.json());
}

interface Page {
  items: NoteSummary[];
  page: number;
  pageSize: number;
  total: number;
  raw: Array<Record<string, unknown>>;
}

async function listNotes(qs: Record<string, string | number>): Promise<Page> {
  const query = new URLSearchParams(
    Object.entries(qs).map(([k, v]): [string, string] => [k, String(v)]),
  ).toString();
  const res = await h.api('GET', `/notes${query ? `?${query}` : ''}`);
  expect(res.statusCode).toBe(200);
  const body = res.json() as {
    items: Array<Record<string, unknown>>;
    page: number;
    pageSize: number;
    total: number;
  };
  return {
    items: body.items.map((i) => noteSummarySchema.parse(i)),
    page: body.page,
    pageSize: body.pageSize,
    total: body.total,
    raw: body.items,
  };
}

const ids = (p: Page): string[] => p.items.map((i) => i.id);
const sorted = (a: string[]): string[] => [...a].sort();

describe('401 sem cookie (notas e tags)', () => {
  const id = randomUUID();
  it.each([
    ['GET', '/notes', undefined],
    ['GET', `/notes/${id}`, undefined],
    ['POST', '/notes', { title: 'x', bodyMd: 'y' }],
    ['PATCH', `/notes/${id}`, { title: 'x' }],
    ['DELETE', `/notes/${id}`, undefined],
    ['GET', '/tags?q=a', undefined],
    ['DELETE', `/tags/${id}`, undefined],
  ] as const)('%s %s', async (method, url, payload) => {
    const res = await h.anon(method, url, payload);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('GET /notes/:id sem cookie não vaza a nota', async () => {
    const n = await createNote({ bodyMd: `segredo-${sfx}` });
    const res = await h.anon('GET', `/notes/${n.id}`);
    expect(res.statusCode).toBe(401);
    expect(res.body).not.toContain(`segredo-${sfx}`);
  });
});

describe('POST /notes e GET /notes/:id', () => {
  it('201 com topicIds e tags; GET devolve bodyMd, topicIds, tags normalizadas, cardCount 0, datas ISO', async () => {
    const title = uniq('Título');
    const bodyMd = `# Olá\n\n- item ${sfx}\n\n\`\`\`ts\nconst x = 1;\n\`\`\``;
    const created = await createNote({
      title,
      bodyMd,
      topicIds: [topicC],
      tags: [tag('Node'), ` ${tag('node')} `, tag('TS')],
    });
    expect(created.title).toBe(title);
    expect(created.bodyMd).toBe(bodyMd);

    const n = await getNote(created.id);
    expect(n.id).toBe(created.id);
    expect(n.title).toBe(title);
    expect(n.bodyMd).toBe(bodyMd);
    expect(n.topicIds).toEqual([topicC]);
    expect(sorted(n.tags)).toEqual(sorted([tag('node'), tag('ts')]));
    expect(n.cardCount).toBe(0);
    expectIso(n.createdAt);
    expectIso(n.updatedAt);
  });

  it('"Node" e " node " viram uma única tag "node" no banco', async () => {
    const name = tag('dup');
    await createNote({ tags: [name.toUpperCase(), `  ${name}  `, name] });
    await createNote({ tags: [`${name.toUpperCase()} `] });
    const rows = await h.prisma.tag.findMany({ where: { name: { contains: `dup-${sfx}` } } });
    expect(rows.map((r) => r.name)).toEqual([name]);
  });

  it('topicIds e tags são opcionais (default [])', async () => {
    const res = await h.api('POST', '/notes', { title: uniq('min'), bodyMd: '' });
    expect(res.statusCode).toBe(201);
    const n = noteSchema.parse(res.json());
    noteIds.add(n.id);
    expect(n.topicIds).toEqual([]);
    expect(n.tags).toEqual([]);
    expect(n.bodyMd).toBe('');
  });

  it('título é gravado com trim', async () => {
    const base = uniq('trim');
    const n = await createNote({ title: `   ${base}  ` });
    expect((await getNote(n.id)).title).toBe(base);
  });

  it('nota com vários temas de trilhas diferentes', async () => {
    const n = await createNote({ topicIds: [topicP, topicX] });
    expect(sorted((await getNote(n.id)).topicIds)).toEqual(sorted([topicP, topicX]));
  });

  it.each([
    ['sem title', () => ({ bodyMd: 'x' })],
    ['title vazio', () => ({ title: '', bodyMd: 'x' })],
    ['title só espaços', () => ({ title: '   ', bodyMd: 'x' })],
    ['title > 200', () => ({ title: 't'.repeat(201), bodyMd: 'x' })],
    ['sem bodyMd', () => ({ title: 'x' })],
    ['topicIds com não-uuid', () => ({ title: 'x', bodyMd: 'x', topicIds: ['abc'] })],
    ['tags com string vazia', () => ({ title: 'x', bodyMd: 'x', tags: ['  '] })],
    ['tag > 64', () => ({ title: 'x', bodyMd: 'x', tags: ['t'.repeat(65)] })],
    [
      '21 tags',
      () => ({ title: 'x', bodyMd: 'x', tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }),
    ],
    ['tags não-array', () => ({ title: 'x', bodyMd: 'x', tags: 'a,b' })],
  ])('400: %s', async (_l, build) => {
    const res = await h.api('POST', '/notes', build());
    expect(res.statusCode).toBe(400);
  });

  it('POST com título inválido não cria a nota', async () => {
    const marker = `nao-criar-${sfx}`;
    const res = await h.api('POST', '/notes', { title: '', bodyMd: marker });
    expect(res.statusCode).toBe(400);
    expect(await h.prisma.note.count({ where: { bodyMd: marker } })).toBe(0);
  });

  it('topicId inexistente (uuid válido) → 4xx, não 5xx, e não cria', async () => {
    const title = uniq('ghost-topic');
    const res = await h.api('POST', '/notes', {
      title,
      bodyMd: 'x',
      topicIds: [randomUUID()],
      tags: [],
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(await h.prisma.note.count({ where: { title } })).toBe(0);
  });

  it('GET /notes/:id 404 para inexistente; 400 para malformado', async () => {
    const r = await h.api('GET', `/notes/${randomUUID()}`);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
    expect((await h.api('GET', '/notes/not-a-uuid')).statusCode).toBe(400);
  });
});

describe('GET /notes (lista e filtros)', () => {
  let nC: Note; // no subtema C (de P, trilha T)
  let nP: Note; // no tema P
  let nX: Note; // no tema X (trilha T2)
  let nNone: Note; // sem tema
  const fTag = tag('filtro');

  beforeAll(async () => {
    nC = await createNote({ topicIds: [topicC], tags: [fTag, tag('so-c')] });
    nP = await createNote({ topicIds: [topicP], tags: [fTag] });
    nX = await createNote({ topicIds: [topicX], tags: [fTag] });
    nNone = await createNote({ tags: [fTag] });
  });

  it('itens têm shape de NoteSummary e nunca trazem bodyMd', async () => {
    const p = await listNotes({ tag: fTag, pageSize: 100 });
    expect(p.items.length).toBeGreaterThan(0);
    for (const raw of p.raw) {
      expect(raw).not.toHaveProperty('bodyMd');
      expect(raw).not.toHaveProperty('body_md');
      expectIso(raw.updatedAt);
    }
    const c = p.items.find((i) => i.id === nC.id)!;
    expect(c.title).toBe(nC.title);
    expect(c.topicIds).toEqual([topicC]);
    expect(sorted(c.tags)).toEqual(sorted([fTag, tag('so-c')]));
  });

  it('defaults de paginação: page 1, pageSize 20', async () => {
    const p = await listNotes({});
    expect(p.page).toBe(1);
    expect(p.pageSize).toBe(20);
    expect(p.items.length).toBeLessThanOrEqual(20);
    expect(p.total).toBeGreaterThanOrEqual(p.items.length);
  });

  it('filtro tag: só notas com a tag', async () => {
    const p = await listNotes({ tag: fTag, pageSize: 100 });
    expect(sorted(ids(p))).toEqual(sorted([nC.id, nP.id, nX.id, nNone.id]));
    expect(p.total).toBe(4);
    const only = await listNotes({ tag: tag('so-c'), pageSize: 100 });
    expect(ids(only)).toEqual([nC.id]);
  });

  it('filtro tag inexistente → vazio, total 0', async () => {
    const p = await listNotes({ tag: tag('nunca-usada') });
    expect(p.items).toEqual([]);
    expect(p.total).toBe(0);
  });

  it('filtro topicId inclui a subárvore: nota do subtema aparece ao filtrar pelo pai', async () => {
    const p = await listNotes({ topicId: topicP, tag: fTag, pageSize: 100 });
    expect(sorted(ids(p))).toEqual(sorted([nC.id, nP.id]));
  });

  it('filtro topicId pelo subtema não inclui o pai', async () => {
    const p = await listNotes({ topicId: topicC, tag: fTag, pageSize: 100 });
    expect(ids(p)).toEqual([nC.id]);
  });

  it('filtro topicId sem tag também resolve a subárvore', async () => {
    const p = await listNotes({ topicId: topicP, pageSize: 100 });
    expect(ids(p)).toEqual(expect.arrayContaining([nC.id, nP.id]));
    expect(ids(p)).not.toContain(nX.id);
    expect(ids(p)).not.toContain(nNone.id);
  });

  it('filtro trackId: todas as notas em qualquer tema da trilha', async () => {
    const t = await listNotes({ trackId: trackT, tag: fTag, pageSize: 100 });
    expect(sorted(ids(t))).toEqual(sorted([nC.id, nP.id]));
    const t2 = await listNotes({ trackId: trackT2, tag: fTag, pageSize: 100 });
    expect(ids(t2)).toEqual([nX.id]);
  });

  it('nota em temas de duas trilhas aparece uma vez em cada filtro (sem duplicar)', async () => {
    const both = await createNote({ topicIds: [topicC, topicP, topicX], tags: [tag('dupl')] });
    const byTrack = await listNotes({ trackId: trackT, tag: tag('dupl'), pageSize: 100 });
    expect(ids(byTrack)).toEqual([both.id]);
    expect(byTrack.total).toBe(1);
    const byTopic = await listNotes({ topicId: topicP, tag: tag('dupl'), pageSize: 100 });
    expect(ids(byTopic)).toEqual([both.id]);
    expect(byTopic.total).toBe(1);
  });

  it('filtros por topicId/trackId inexistentes → vazio (não 5xx)', async () => {
    const res1 = await h.api('GET', `/notes?topicId=${randomUUID()}`);
    expect(res1.statusCode).toBeLessThan(500);
    if (res1.statusCode === 200) expect((res1.json() as { items: unknown[] }).items).toEqual([]);
    const res2 = await h.api('GET', `/notes?trackId=${randomUUID()}`);
    expect(res2.statusCode).toBeLessThan(500);
    if (res2.statusCode === 200) expect((res2.json() as { items: unknown[] }).items).toEqual([]);
  });

  it('paginação: pageSize=1 percorre as páginas com total coerente e sem repetir', async () => {
    const p1 = await listNotes({ tag: fTag, pageSize: 1, page: 1 });
    expect(p1.page).toBe(1);
    expect(p1.pageSize).toBe(1);
    expect(p1.total).toBe(4);
    expect(p1.items).toHaveLength(1);

    const p2 = await listNotes({ tag: fTag, pageSize: 1, page: 2 });
    expect(p2.page).toBe(2);
    expect(p2.total).toBe(4);
    expect(p2.items).toHaveLength(1);
    expect(p2.items[0]!.id).not.toBe(p1.items[0]!.id);

    const p3 = await listNotes({ tag: fTag, pageSize: 1, page: 3 });
    const p4 = await listNotes({ tag: fTag, pageSize: 1, page: 4 });
    const all = [...ids(p1), ...ids(p2), ...ids(p3), ...ids(p4)];
    expect(sorted(all)).toEqual(sorted([nC.id, nP.id, nX.id, nNone.id]));

    const p5 = await listNotes({ tag: fTag, pageSize: 1, page: 5 });
    expect(p5.items).toEqual([]);
    expect(p5.total).toBe(4);
  });

  it('pageSize=3 → página 2 com o resto (1 item)', async () => {
    const p2 = await listNotes({ tag: fTag, pageSize: 3, page: 2 });
    expect(p2.items).toHaveLength(1);
    expect(p2.total).toBe(4);
  });

  it.each([
    ['pageSize=101', 'pageSize=101'],
    ['pageSize=0', 'pageSize=0'],
    ['page=0', 'page=0'],
    ['page=-1', 'page=-1'],
    ['page não numérico', 'page=abc'],
    ['topicId malformado', 'topicId=abc'],
    ['trackId malformado', 'trackId=abc'],
    ['tag > 64', `tag=${'t'.repeat(65)}`],
  ])('400: %s', async (_l, qs) => {
    const res = await h.api('GET', `/notes?${qs}`);
    expect(res.statusCode).toBe(400);
  });

  it('pageSize=100 é aceito', async () => {
    const p = await listNotes({ pageSize: 100 });
    expect(p.pageSize).toBe(100);
  });
});

describe('PATCH /notes/:id', () => {
  it('tags e topicIds enviados substituem o conjunto inteiro', async () => {
    const n = await createNote({ topicIds: [topicP, topicC], tags: [tag('a'), tag('b')] });
    const res = await h.api('PATCH', `/notes/${n.id}`, {
      topicIds: [topicX],
      tags: [tag('C'), tag('b')],
    });
    expect(res.statusCode).toBe(200);
    tagNames.add(tag('c'));
    const after = await getNote(n.id);
    expect(after.topicIds).toEqual([topicX]);
    expect(sorted(after.tags)).toEqual(sorted([tag('b'), tag('c')]));
    // filtros refletem o novo conjunto
    expect(ids(await listNotes({ tag: tag('a'), pageSize: 100 }))).not.toContain(n.id);
    expect(ids(await listNotes({ topicId: topicP, pageSize: 100 }))).not.toContain(n.id);
    expect(ids(await listNotes({ topicId: topicX, pageSize: 100 }))).toContain(n.id);
  });

  it('listas vazias limpam os conjuntos', async () => {
    const n = await createNote({ topicIds: [topicC], tags: [tag('limpar')] });
    const res = await h.api('PATCH', `/notes/${n.id}`, { topicIds: [], tags: [] });
    expect(res.statusCode).toBe(200);
    const after = await getNote(n.id);
    expect(after.topicIds).toEqual([]);
    expect(after.tags).toEqual([]);
  });

  it('parcial: só title preserva bodyMd, tags, topicIds e createdAt', async () => {
    const n = await createNote({ bodyMd: 'corpo original', topicIds: [topicC], tags: [tag('keep')] });
    const newTitle = uniq('novo');
    const res = await h.api('PATCH', `/notes/${n.id}`, { title: newTitle });
    expect(res.statusCode).toBe(200);
    const after = await getNote(n.id);
    expect(after.title).toBe(newTitle);
    expect(after.bodyMd).toBe('corpo original');
    expect(after.topicIds).toEqual([topicC]);
    expect(after.tags).toEqual([tag('keep')]);
    expect(after.createdAt).toBe(n.createdAt);
    expect(Date.parse(after.updatedAt)).toBeGreaterThanOrEqual(Date.parse(n.updatedAt));
  });

  it('parcial: só bodyMd preserva title e conjuntos', async () => {
    const n = await createNote({ topicIds: [topicP], tags: [tag('keep2')] });
    const res = await h.api('PATCH', `/notes/${n.id}`, { bodyMd: 'novo corpo' });
    expect(res.statusCode).toBe(200);
    const after = await getNote(n.id);
    expect(after.title).toBe(n.title);
    expect(after.bodyMd).toBe('novo corpo');
    expect(after.topicIds).toEqual([topicP]);
    expect(after.tags).toEqual([tag('keep2')]);
  });

  it('400 com title vazio e a nota fica intacta', async () => {
    const n = await createNote();
    const res = await h.api('PATCH', `/notes/${n.id}`, { title: '  ' });
    expect(res.statusCode).toBe(400);
    expect((await getNote(n.id)).title).toBe(n.title);
  });

  it('400 com tags inválidas e nada muda', async () => {
    const n = await createNote({ tags: [tag('intacta')] });
    const res = await h.api('PATCH', `/notes/${n.id}`, { tags: ['t'.repeat(65)] });
    expect(res.statusCode).toBe(400);
    expect((await getNote(n.id)).tags).toEqual([tag('intacta')]);
  });

  it('404 para inexistente; 400 para id malformado', async () => {
    expect((await h.api('PATCH', `/notes/${randomUUID()}`, { title: 'x' })).statusCode).toBe(404);
    expect((await h.api('PATCH', '/notes/abc', { title: 'x' })).statusCode).toBe(400);
  });
});

describe('DELETE /notes/:id (soft delete)', () => {
  it('204; depois GET 404, some da lista e do total; linha fica com deletedAt', async () => {
    const t = tag('del');
    const keep = await createNote({ tags: [t], topicIds: [topicC] });
    const gone = await createNote({ tags: [t], topicIds: [topicC] });
    const before = await listNotes({ tag: t });
    expect(before.total).toBe(2);

    const res = await h.api('DELETE', `/notes/${gone.id}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');

    const g = await h.api('GET', `/notes/${gone.id}`);
    expect(g.statusCode).toBe(404);
    expect(g.json()).toMatchObject({ error: 'not_found' });

    const after = await listNotes({ tag: t });
    expect(ids(after)).toEqual([keep.id]);
    expect(after.total).toBe(1);
    expect(ids(await listNotes({ topicId: topicP, pageSize: 100 }))).not.toContain(gone.id);
    expect(ids(await listNotes({ trackId: trackT, pageSize: 100 }))).not.toContain(gone.id);

    const row = await h.prisma.note.findUnique({ where: { id: gone.id } });
    expect(row).not.toBeNull();
    expect(row!.deletedAt).not.toBeNull();
  });

  it('nota apagada: PATCH 404 e DELETE de novo 404', async () => {
    const n = await createNote();
    expect((await h.api('DELETE', `/notes/${n.id}`)).statusCode).toBe(204);
    expect((await h.api('PATCH', `/notes/${n.id}`, { title: 'x' })).statusCode).toBe(404);
    expect((await h.api('DELETE', `/notes/${n.id}`)).statusCode).toBe(404);
  });

  it('404 inexistente; 400 malformado', async () => {
    expect((await h.api('DELETE', `/notes/${randomUUID()}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/notes/abc')).statusCode).toBe(400);
  });
});

describe('Tags', () => {
  async function searchTags(q: string): Promise<Tag[]> {
    const res = await h.api('GET', `/tags?q=${encodeURIComponent(q)}`);
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: unknown[] };
    expect(body.items.length).toBeLessThanOrEqual(20);
    return body.items.map((t) => tagSchema.parse(t));
  }

  it('GET /tags?q= encontra a tag criada via nota (já normalizada), uma única vez', async () => {
    const name = tag('busca');
    await createNote({ tags: [` ${name.toUpperCase()} `] });
    const found = (await searchTags(name)).filter((t) => t.name === name);
    expect(found).toHaveLength(1);
    expect((await searchTags(name)).some((t) => t.name === name.toUpperCase())).toBe(false);
  });

  it('busca por prefixo encontra', async () => {
    const name = tag('prefixo');
    await createNote({ tags: [name] });
    const items = await searchTags(name.slice(0, -3));
    expect(items.map((t) => t.name)).toContain(name);
  });

  it('GET /tags sem q → 200 com no máximo 20', async () => {
    const res = await h.api('GET', '/tags');
    expect(res.statusCode).toBe(200);
    const body = res.json() as { items: unknown[] };
    expect(body.items.length).toBeLessThanOrEqual(20);
    for (const t of body.items) tagSchema.parse(t);
  });

  it('TOP 20: com 25 tags casando, devolve 20', async () => {
    const base = tag('top');
    const names = Array.from({ length: 25 }, (_, i) => `${base}-${String(i).padStart(2, '0')}`);
    await createNote({ tags: names.slice(0, 20) });
    await createNote({ tags: names.slice(20) });
    const items = await searchTags(base);
    expect(items).toHaveLength(20);
    for (const t of items) expect(t.name.startsWith(base)).toBe(true);
  });

  it('q > 64 → 400', async () => {
    expect((await h.api('GET', `/tags?q=${'q'.repeat(65)}`)).statusCode).toBe(400);
  });

  it('q com curingas SQL não vira coringa (% e _ literais)', async () => {
    const name = tag('lit');
    await createNote({ tags: [name] });
    // Nenhuma tag tem '%' ou '_' no nome; se virassem coringa, as nossas (que contêm sfx) casariam.
    expect((await searchTags(`%${sfx}%`)).filter((t) => t.name.includes(sfx))).toEqual([]);
    expect((await searchTags(`l_t-${sfx}`)).filter((t) => t.name.includes(sfx))).toEqual([]);
  });

  it('DELETE /tags/:id → 204; some das notas e da busca', async () => {
    const name = tag('apagar');
    const other = tag('fica');
    const n = await createNote({ tags: [name, other] });
    const t = (await searchTags(name)).find((x) => x.name === name)!;
    expect(t).toBeDefined();

    const res = await h.api('DELETE', `/tags/${t.id}`);
    expect(res.statusCode).toBe(204);
    expect((await searchTags(name)).some((x) => x.name === name)).toBe(false);
    expect((await getNote(n.id)).tags).toEqual([other]);
    expect(ids(await listNotes({ tag: name }))).toEqual([]);
  });

  it('DELETE /tags/:id 404 inexistente; 400 malformado', async () => {
    expect((await h.api('DELETE', `/tags/${randomUUID()}`)).statusCode).toBe(404);
    expect((await h.api('DELETE', '/tags/abc')).statusCode).toBe(400);
  });
});

describe('fixar notas', () => {
  it('fixa e desafixa sem alterar updatedAt, e lista só as fixadas', async () => {
    const created = await h.api('POST', '/notes', { title: uniq('pin'), bodyMd: 'x' });
    expect(created.statusCode).toBe(201);
    const n = noteSchema.parse(created.json());
    noteIds.add(n.id);
    expect(n.pinned).toBe(false);

    const res = await h.api('PATCH', `/notes/${n.id}`, { pinned: true });
    expect(res.statusCode).toBe(200);
    const pinned = noteSchema.parse(res.json());
    expect(pinned.pinned).toBe(true);
    expect(pinned.updatedAt).toBe(n.updatedAt);
    expect(ids(await listNotes({ pinned: 'true' }))).toContain(n.id);

    const off = noteSchema.parse((await h.api('PATCH', `/notes/${n.id}`, { pinned: false })).json());
    expect(off.pinned).toBe(false);
    expect(ids(await listNotes({ pinned: 'true' }))).not.toContain(n.id);
  });

  it('rejeita pinned inválido na listagem', async () => {
    expect((await h.api('GET', '/notes?pinned=nao')).statusCode).toBe(400);
  });
});
