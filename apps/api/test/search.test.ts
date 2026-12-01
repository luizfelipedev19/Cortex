import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { searchResponseSchema } from '@cortex/shared';
import type { SearchResponse } from '@cortex/shared';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, qs } from './helpers/fixtures.js';

let h: Harness;
const fx = new Fixtures(() => h);
// Termo-base único do arquivo (só letras/dígitos): nenhum dado real o contém.
const tok = `zq${fx.sfx}`;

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

async function search(
  params: Record<string, string | number | undefined>,
): Promise<SearchResponse> {
  const res = await h.api('GET', `/search${qs(params)}`);
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as { items: Array<Record<string, unknown>> };
  for (const raw of body.items) {
    expect(raw).not.toHaveProperty('bodyMd');
    expect(raw).not.toHaveProperty('frontMd');
    expect(raw).not.toHaveProperty('backMd');
  }
  return searchResponseSchema.parse(body);
}

const ids = (r: SearchResponse): string[] => r.items.map((i) => i.id);
const sorted = (a: string[]): string[] => [...a].sort();

describe('401 sem cookie (busca)', () => {
  it('GET /search', async () => {
    const res = await h.anon('GET', `/search?q=${tok}`);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });
});

describe('validação de query', () => {
  it.each([
    ['sem q', ''],
    ['q com 1 char', 'q=a'],
    ['q que vira 1 char após trim', `q=${encodeURIComponent('  a  ')}`],
    ['q > 100', `q=${'a'.repeat(101)}`],
    ['type inválido', 'q=ab&type=foo'],
    ['pageSize=101', 'q=ab&pageSize=101'],
    ['pageSize=0', 'q=ab&pageSize=0'],
    ['page=0', 'q=ab&page=0'],
    ['trackId malformado', 'q=ab&trackId=abc'],
    ['topicId malformado', 'q=ab&topicId=abc'],
    ['tag > 64', `q=ab&tag=${'t'.repeat(65)}`],
  ])('400: %s', async (_l, q) => {
    expect((await h.api('GET', `/search${q ? `?${q}` : ''}`)).statusCode).toBe(400);
  });

  it('q com 2 e com 100 chars → 200; defaults page 1, pageSize 20', async () => {
    const r2 = await search({ q: 'zz' });
    expect(r2.page).toBe(1);
    expect(r2.pageSize).toBe(20);
    expect(r2.items.length).toBeLessThanOrEqual(20);
    const r100 = await search({ q: `${tok}${'y'.repeat(100 - tok.length)}` });
    expect(r100.items).toEqual([]);
    expect(r100.hasMore).toBe(false);
  });
});

describe('o que é encontrado', () => {
  it('nota por título: kind note, title da nota, updatedAt ISO', async () => {
    const title = `Título ${tok}titulo`;
    const n = await fx.createNote({ title, bodyMd: 'corpo qualquer' });
    const r = await search({ q: `${tok}titulo` });
    const hit = r.items.find((i) => i.id === n.id);
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('note');
    expect(hit!.title).toBe(title);
    expectIso(hit!.updatedAt);
  });

  it('nota por corpo: snippet contém o termo', async () => {
    const term = `${tok}corpo`;
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `${'antes '.repeat(80)}o termo ${term} aparece aqui ${'depois '.repeat(80)}`,
    });
    const r = await search({ q: term });
    const hit = r.items.find((i) => i.id === n.id);
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('note');
    expect(hit!.snippet.toLowerCase()).toContain(term.toLowerCase());
    // snippet é um trecho em volta do termo, não o corpo inteiro
    expect(hit!.snippet.length).toBeLessThan(1000);
  });

  it('card pelo front: kind card', async () => {
    const term = `${tok}frente`;
    const c = await fx.createCard({ frontMd: `Pergunta ${term}?`, backMd: 'resposta' });
    const r = await search({ q: term });
    const hit = r.items.find((i) => i.id === c.id);
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('card');
    expect(typeof hit!.title).toBe('string');
  });

  it('insensível a caixa', async () => {
    const term = `${tok}caixa`;
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `texto ${term.toUpperCase()} fim`,
    });
    expect(ids(await search({ q: term.toLowerCase() }))).toContain(n.id);
    expect(ids(await search({ q: term.toUpperCase() }))).toContain(n.id);
  });

  it('insensível a acento: "programacao" acha "programação" (e vice-versa)', async () => {
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `curso de programação${tok} básico`,
    });
    const r = await search({ q: `programacao${tok}` });
    const hit = r.items.find((i) => i.id === n.id);
    expect(hit).toBeDefined();
    expect(hit!.snippet).toContain('programação');
    expect(ids(await search({ q: `PROGRAMAÇÃO${tok}` }))).toContain(n.id);

    const n2 = await fx.createNote({ title: `nota ${fx.sfx}`, bodyMd: `sem acento: acao${tok}` });
    expect(ids(await search({ q: `ação${tok}` }))).toContain(n2.id);
  });

  it('% e _ e [ ] são literais, não curingas', async () => {
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `${tok}pct 50 off; ${tok}a1b; taxa 50%${tok}x`,
    });
    // Se % fosse curinga, "<tok>pct%" casaria "<tok>pct 50 off".
    expect(ids(await search({ q: `${tok}pct%` }))).not.toContain(n.id);
    expect(ids(await search({ q: `%${tok}pct` }))).not.toContain(n.id);
    // Se _ fosse curinga, "<tok>a_b" casaria "<tok>a1b".
    expect(ids(await search({ q: `${tok}a_b` }))).not.toContain(n.id);
    // Se [] fosse classe de caracteres, "<tok>[a]1b" casaria "<tok>a1b".
    expect(ids(await search({ q: `${tok}[a]1b` }))).not.toContain(n.id);
    // O % literal presente no texto é encontrado.
    expect(ids(await search({ q: `50%${tok}x` }))).toContain(n.id);
  });

  it('q só com curingas não casa tudo: "<sufixo único>%" devolve vazio', async () => {
    const r = await search({ q: `${randomUUID().slice(0, 8)}%`, pageSize: 100 });
    expect(r.items).toEqual([]);
    expect(r.hasMore).toBe(false);
  });

  it('_ e \\ literais presentes no texto são encontrados', async () => {
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `var snake_${tok} e c:\\dir${tok}`,
    });
    expect(ids(await search({ q: `snake_${tok}` }))).toContain(n.id);
    expect(ids(await search({ q: `\\dir${tok}` }))).toContain(n.id);
  });

  it('snippet é texto puro (sem marcação de destaque HTML)', async () => {
    const term = `${tok}snip`;
    const n = await fx.createNote({
      title: `nota ${fx.sfx}`,
      bodyMd: `um parágrafo com ${term} no meio`,
    });
    const hit = (await search({ q: term })).items.find((i) => i.id === n.id)!;
    expect(hit).toBeDefined();
    expect(hit.snippet).not.toMatch(/<\/?[a-z][^>]*>/i);
  });
});

describe('filtros', () => {
  const term = `${tok}filtro`;
  let nC = ''; // nota no subtema C
  let nX = ''; // nota no tema X (trilha T2)
  let nTag = ''; // nota sem tema, com tag
  let cC = ''; // card no subtema C, com tag
  let cNone = ''; // card sem tema, sem tag
  const fTag = fx.tag('busca');

  beforeAll(async () => {
    nC = (await fx.createNote({ title: `nC ${term}`, topicIds: [topicC] })).id;
    nX = (await fx.createNote({ title: `nX ${term}`, topicIds: [topicX] })).id;
    nTag = (await fx.createNote({ title: `nTag ${term}`, tags: [fTag] })).id;
    cC = (await fx.createCard({ frontMd: `cC ${term}`, topicId: topicC, tags: [fTag] })).id;
    cNone = (await fx.createCard({ frontMd: `cNone ${term}` })).id;
  });

  it('sem filtro: todos os 5', async () => {
    expect(sorted(ids(await search({ q: term, pageSize: 100 })))).toEqual(
      sorted([nC, nX, nTag, cC, cNone]),
    );
  });

  it('type=note / type=card / type=all', async () => {
    const notes = await search({ q: term, type: 'note', pageSize: 100 });
    expect(sorted(ids(notes))).toEqual(sorted([nC, nX, nTag]));
    for (const i of notes.items) expect(i.kind).toBe('note');
    const cards = await search({ q: term, type: 'card', pageSize: 100 });
    expect(sorted(ids(cards))).toEqual(sorted([cC, cNone]));
    for (const i of cards.items) expect(i.kind).toBe('card');
    expect(ids(await search({ q: term, type: 'all', pageSize: 100 }))).toHaveLength(5);
  });

  it('tag', async () => {
    expect(sorted(ids(await search({ q: term, tag: fTag, pageSize: 100 })))).toEqual(
      sorted([nTag, cC]),
    );
    expect(ids(await search({ q: term, tag: fx.tag('nunca'), pageSize: 100 }))).toEqual([]);
  });

  it('topicId inclui a subárvore (nota e card do subtema aparecem ao filtrar pelo pai)', async () => {
    const byP = ids(await search({ q: term, topicId: topicP, pageSize: 100 }));
    expect(byP).toEqual(expect.arrayContaining([nC, cC]));
    expect(byP).not.toContain(nX);
    expect(byP).not.toContain(nTag);
    expect(byP).not.toContain(cNone);
    const byX = ids(await search({ q: term, topicId: topicX, pageSize: 100 }));
    expect(byX).toEqual([nX]);
  });

  it('trackId', async () => {
    const t = ids(await search({ q: term, trackId: trackT, pageSize: 100 }));
    expect(t).toEqual(expect.arrayContaining([nC, cC]));
    expect(t).not.toContain(nX);
    expect(t).not.toContain(cNone);
    expect(ids(await search({ q: term, trackId: trackT2, pageSize: 100 }))).toEqual([nX]);
  });

  it('filtros combinados: type=card + topicId', async () => {
    expect(ids(await search({ q: term, type: 'card', topicId: topicP, pageSize: 100 }))).toEqual([
      cC,
    ]);
  });
});

describe('deletados e paginação/ordem', () => {
  it('nota e card deletados não aparecem (controle positivo antes)', async () => {
    const term = `${tok}apagado`;
    const n = await fx.createNote({ title: `n ${term}` });
    const c = await fx.createCard({ frontMd: `c ${term}` });
    expect(sorted(ids(await search({ q: term })))).toEqual(sorted([n.id, c.id]));
    expect((await h.api('DELETE', `/notes/${n.id}`)).statusCode).toBe(204);
    expect((await h.api('DELETE', `/cards/${c.id}`)).statusCode).toBe(204);
    const r = await search({ q: term });
    expect(r.items).toEqual([]);
    expect(r.hasMore).toBe(false);
  });

  it('pageSize=1 com 2 resultados: página 1 hasMore true, página 2 hasMore false, página 3 vazia', async () => {
    const term = `${tok}pagina`;
    const a = await fx.createNote({ title: `a ${term}` });
    const b = await fx.createCard({ frontMd: `b ${term}` });
    const p1 = await search({ q: term, pageSize: 1, page: 1 });
    expect(p1.items).toHaveLength(1);
    expect(p1.hasMore).toBe(true);
    expect(p1.page).toBe(1);
    expect(p1.pageSize).toBe(1);
    const p2 = await search({ q: term, pageSize: 1, page: 2 });
    expect(p2.items).toHaveLength(1);
    expect(p2.hasMore).toBe(false);
    expect(p2.page).toBe(2);
    expect(sorted([...ids(p1), ...ids(p2)])).toEqual(sorted([a.id, b.id]));
    const p3 = await search({ q: term, pageSize: 1, page: 3 });
    expect(p3.items).toEqual([]);
    expect(p3.hasMore).toBe(false);
    const all = await search({ q: term, pageSize: 2 });
    expect(all.items).toHaveLength(2);
    expect(all.hasMore).toBe(false);
  });

  it('ordenado por updatedAt desc (notas e cards misturados; editar sobe para o topo)', async () => {
    const term = `${tok}ordem`;
    const a = await fx.createNote({ title: `a ${term}` });
    await sleep(30);
    const b = await fx.createNote({ title: `b ${term}` });
    await sleep(30);
    const c = await fx.createCard({ frontMd: `c ${term}` });
    await sleep(30);
    expect((await h.api('PATCH', `/notes/${a.id}`, { bodyMd: 'editado' })).statusCode).toBe(200);

    const r = await search({ q: term });
    expect(ids(r)).toEqual([a.id, c.id, b.id]);
    const times = r.items.map((i) => Date.parse(i.updatedAt));
    for (let i = 1; i < times.length; i++) expect(times[i - 1]!).toBeGreaterThanOrEqual(times[i]!);
  });
});
