import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { questionDetailSchema, searchResponseSchema } from '@cortex/shared';
import type { QuestionDetail, SearchResponse } from '@cortex/shared';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, qs } from './helpers/fixtures.js';

// Contrato: docs/adr/0003-mvp2.md (Decisões → Busca; API → Busca; U4 → Busca; Riscos → Busca).
// Banco de dev com dados reais: todo enunciado carrega fx.sfx e o termo `tok` (único do arquivo);
// o afterAll apaga só as NOSSAS questões. Nenhuma asserção depende de contagem global.
let h: Harness;
const fx = new Fixtures(() => h);
const tok = `zq${fx.sfx}`;
const questionIds = new Set<string>();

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
  const { prisma } = h;
  const stray = await prisma.question.findMany({
    where: { statementMd: { contains: fx.sfx } },
    select: { id: true },
  });
  for (const s of stray) questionIds.add(s.id);
  const all = [...questionIds];
  for (let i = 0; i < all.length; i += 500) {
    const ids = all.slice(i, i + 500);
    await prisma.questionAttempt.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.questionOption.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
  }
  await fx.cleanup();
  await h.close();
});

// ---------- helpers ----------

type Body = Record<string, unknown>;

async function createQ(payload: Body): Promise<QuestionDetail> {
  const res = await h.api('POST', '/questions', payload);
  expect(res.statusCode, res.body).toBe(201);
  const q = questionDetailSchema.parse(res.json());
  questionIds.add(q.id);
  return q;
}

/** single com enunciado marcado (sfx) e opções neutras; `extra` sobrescreve. */
const single = (statement: string, extra: Body = {}): Promise<QuestionDetail> =>
  createQ({
    type: 'single',
    statementMd: `${statement} ${fx.sfx}`,
    options: [
      { textMd: 'alternativa neutra a', isCorrect: true },
      { textMd: 'alternativa neutra b', isCorrect: false },
    ],
    ...extra,
  });

async function search(
  params: Record<string, string | number | undefined>,
): Promise<SearchResponse> {
  const res = await h.api('GET', `/search${qs(params)}`);
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as { items: Array<Record<string, unknown>> };
  for (const raw of body.items) {
    // Busca devolve só {kind,id,title,snippet,updatedAt}: nada de markdown cru nem gabarito.
    for (const k of ['statementMd', 'explanationMd', 'answerMd', 'options', 'bodyMd', 'frontMd']) {
      expect(raw, k).not.toHaveProperty(k);
    }
  }
  return searchResponseSchema.parse(body);
}

const ids = (r: SearchResponse): string[] => r.items.map((i) => i.id);
const sorted = (a: string[]): string[] => [...a].sort();
const qsearch = (q: string, extra: Record<string, string | number | undefined> = {}) =>
  search({ q, type: 'question', pageSize: 100, ...extra });

// ---------- validação ----------

describe('validação (type=question)', () => {
  it.each([
    ['q com 1 char', 'q=a&type=question'],
    ['q vazio', 'q=&type=question'],
    ['q que vira 1 char após trim', `q=${encodeURIComponent('  a ')}&type=question`],
    ['type desconhecido', 'q=ab&type=questions'],
  ])('400: %s', async (_l, query) => {
    expect((await h.api('GET', `/search?${query}`)).statusCode).toBe(400);
  });

  it('401 sem cookie com type=question', async () => {
    const res = await h.anon('GET', `/search?q=${tok}&type=question`);
    expect(res.statusCode).toBe(401);
  });

  it('type=question sem resultado → 200 vazio, hasMore false', async () => {
    const r = await qsearch(`${tok}nada${randomUUID().slice(0, 6)}`);
    expect(r.items).toEqual([]);
    expect(r.hasMore).toBe(false);
  });
});

// ---------- o que é encontrado ----------

describe('o que é encontrado (questões)', () => {
  it('por enunciado: kind question, title = preview, snippet texto puro com o termo, updatedAt ISO', async () => {
    const term = `${tok}enun`;
    const q = await single(`Qual **é** o ${term} correto?`);
    const r = await qsearch(term);
    const hit = r.items.find((i) => i.id === q.id);
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe('question');
    expect(hit!.title).toBe(q.preview);
    expect(hit!.title).not.toContain('**');
    expect(hit!.snippet.toLowerCase()).toContain(term.toLowerCase());
    expect(hit!.snippet).not.toMatch(/<\/?[a-z][^>]*>/i);
    expectIso(hit!.updatedAt);
  });

  it('snippet é um trecho em volta do termo, não o enunciado inteiro', async () => {
    const term = `${tok}trecho`;
    const q = await single(`${'antes '.repeat(200)}o termo ${term} aqui ${'depois '.repeat(200)}`);
    const hit = (await qsearch(term)).items.find((i) => i.id === q.id);
    expect(hit).toBeDefined();
    expect(hit!.snippet.toLowerCase()).toContain(term.toLowerCase());
    expect(hit!.snippet.length).toBeLessThan(1000);
  });

  it('por texto de ALTERNATIVA (mora em question_options)', async () => {
    const term = `${tok}alt`;
    const q = await single('enunciado sem o termo', {
      options: [
        { textMd: 'outra', isCorrect: false },
        { textMd: `a alternativa ${term} certa`, isCorrect: true },
      ],
    });
    expect(ids(await qsearch(term))).toContain(q.id);
  });

  it('por explicação', async () => {
    const term = `${tok}expl`;
    const q = await single('enunciado sem o termo', { explanationMd: `porque ${term} sim` });
    expect(ids(await qsearch(term))).toContain(q.id);
  });

  it('por fonte', async () => {
    const term = `${tok}fonte`;
    const q = await single('enunciado sem o termo', { source: `Banca ${term}` });
    expect(ids(await qsearch(term))).toContain(q.id);
  });

  it('por gabarito de essay (answerMd entra no search_text)', async () => {
    const term = `${tok}gabarito`;
    const q = await createQ({
      type: 'essay',
      statementMd: `dissertativa ${fx.sfx}`,
      answerMd: `modelo com ${term}`,
    });
    expect(ids(await qsearch(term))).toContain(q.id);
  });

  it('true_false e multiple também são achados', async () => {
    const term = `${tok}tipos`;
    const tf = await createQ({
      type: 'true_false',
      statementMd: `afirmação ${term} ${fx.sfx}`,
      correctAnswer: true,
    });
    const mu = await createQ({
      type: 'multiple',
      statementMd: `múltipla ${term} ${fx.sfx}`,
      options: [
        { textMd: 'a', isCorrect: true },
        { textMd: 'b', isCorrect: true },
        { textMd: 'c', isCorrect: false },
      ],
    });
    expect(sorted(ids(await qsearch(term)))).toEqual(sorted([tf.id, mu.id]));
  });

  it('sem diferenciar caixa', async () => {
    const term = `${tok}caixa`;
    const q = await single(`texto ${term.toUpperCase()} fim`);
    expect(ids(await qsearch(term.toLowerCase()))).toContain(q.id);
    expect(ids(await qsearch(term.toUpperCase()))).toContain(q.id);
    const mixed = term.charAt(0).toUpperCase() + term.slice(1);
    expect(ids(await qsearch(mixed))).toContain(q.id);
  });

  it('sem acento: "programacao" acha "programação" e vice-versa; também nas alternativas', async () => {
    const q = await single(`curso de programação${tok} básico`);
    expect(ids(await qsearch(`programacao${tok}`))).toContain(q.id);
    expect(ids(await qsearch(`PROGRAMAÇÃO${tok}`))).toContain(q.id);
    const hit = (await qsearch(`programacao${tok}`)).items.find((i) => i.id === q.id)!;
    // O snippet sai do enunciado original (com acento), não do search_text normalizado.
    expect(hit.snippet).toContain('programação');

    const q2 = await single(`sem acento: acao${tok}`);
    expect(ids(await qsearch(`ação${tok}`))).toContain(q2.id);

    const q3 = await single('enunciado neutro', {
      options: [
        { textMd: `opção Árvore${tok}`, isCorrect: true },
        { textMd: 'outra', isCorrect: false },
      ],
    });
    expect(ids(await qsearch(`arvore${tok}`))).toContain(q3.id);
  });

  it('espaços colapsados: termo com espaços múltiplos no texto é achado por espaço simples', async () => {
    const q = await single(`duas${tok}   palavras${tok}`);
    expect(ids(await qsearch(`duas${tok} palavras${tok}`))).toContain(q.id);
  });

  it('% e _ e [ ] são literais, não curingas', async () => {
    const q = await single(`${tok}pct 50 off; ${tok}a1b; taxa 50%${tok}x; snake_${tok}`);
    expect(ids(await qsearch(`${tok}pct%`))).not.toContain(q.id);
    expect(ids(await qsearch(`%${tok}pct`))).not.toContain(q.id);
    expect(ids(await qsearch(`${tok}a_b`))).not.toContain(q.id);
    expect(ids(await qsearch(`${tok}[a]1b`))).not.toContain(q.id);
    // Controle positivo: os literais presentes no texto são achados.
    expect(ids(await qsearch(`50%${tok}x`))).toContain(q.id);
    expect(ids(await qsearch(`snake_${tok}`))).toContain(q.id);
  });

  it('q só com curinga não casa tudo', async () => {
    const r = await qsearch(`${randomUUID().slice(0, 8)}%`);
    expect(r.items).toEqual([]);
  });

  it('`\\` literal no texto é encontrado (ESCAPE não engole a barra)', async () => {
    const q = await single(`caminho c:\\dir${tok}`);
    expect(ids(await qsearch(`\\dir${tok}`))).toContain(q.id);
  });
});

// ---------- type ----------

describe('type: all / note / card / question', () => {
  const term = `${tok}mix`;
  let noteId = '';
  let cardId = '';
  let qId = '';

  beforeAll(async () => {
    noteId = (await fx.createNote({ title: `nota ${term}` })).id;
    cardId = (await fx.createCard({ frontMd: `card ${term}` })).id;
    qId = (await single(`questão ${term}`)).id;
  });

  it('type=all (e default) traz nota, card e questão com o kind certo', async () => {
    for (const params of [{ type: 'all' }, {}]) {
      const r = await search({ q: term, pageSize: 100, ...params });
      expect(sorted(ids(r))).toEqual(sorted([noteId, cardId, qId]));
      const kinds = Object.fromEntries(r.items.map((i) => [i.id, i.kind]));
      expect(kinds).toEqual({ [noteId]: 'note', [cardId]: 'card', [qId]: 'question' });
    }
  });

  it('type=question só questões', async () => {
    const r = await qsearch(term);
    expect(ids(r)).toEqual([qId]);
    for (const i of r.items) expect(i.kind).toBe('question');
  });

  it('type=note e type=card NÃO devolvem questões', async () => {
    const n = await search({ q: term, type: 'note', pageSize: 100 });
    expect(ids(n)).toEqual([noteId]);
    const c = await search({ q: term, type: 'card', pageSize: 100 });
    expect(ids(c)).toEqual([cardId]);
  });
});

// ---------- filtros ----------

describe('filtros valem para questões', () => {
  const term = `${tok}filtro`;
  const fTag = fx.tag('qbusca');
  let qC = ''; // subtema C (trilha T), com tag
  let qP = ''; // tema P (trilha T)
  let qX = ''; // tema X (trilha T2)
  let qNone = ''; // sem tema, sem tag
  let cardC = ''; // card no C com a tag (controle: filtros não excluem cards indevidamente)

  beforeAll(async () => {
    qC = (await single(`qC ${term}`, { topicId: topicC, tags: [fTag] })).id;
    qP = (await single(`qP ${term}`, { topicId: topicP })).id;
    qX = (await single(`qX ${term}`, { topicId: topicX })).id;
    qNone = (await single(`qNone ${term}`)).id;
    cardC = (await fx.createCard({ frontMd: `cardC ${term}`, topicId: topicC, tags: [fTag] })).id;
  });

  it('tag (sem diferenciar caixa)', async () => {
    expect(ids(await qsearch(term, { tag: fTag }))).toEqual([qC]);
    expect(ids(await qsearch(term, { tag: fTag.toUpperCase() }))).toEqual([qC]);
    expect(sorted(ids(await search({ q: term, tag: fTag, pageSize: 100 })))).toEqual(
      sorted([qC, cardC]),
    );
    expect(ids(await qsearch(term, { tag: fx.tag('nunca') }))).toEqual([]);
  });

  it('topicId inclui a subárvore; pelo subtema não inclui o pai', async () => {
    expect(sorted(ids(await qsearch(term, { topicId: topicP })))).toEqual(sorted([qC, qP]));
    expect(ids(await qsearch(term, { topicId: topicC }))).toEqual([qC]);
    expect(ids(await qsearch(term, { topicId: topicX }))).toEqual([qX]);
    expect(ids(await qsearch(term, { topicId: randomUUID() }))).toEqual([]);
  });

  it('trackId', async () => {
    expect(sorted(ids(await qsearch(term, { trackId: trackT })))).toEqual(sorted([qC, qP]));
    expect(ids(await qsearch(term, { trackId: trackT2 }))).toEqual([qX]);
    const all = ids(await qsearch(term));
    expect(sorted(all)).toEqual(sorted([qC, qP, qX, qNone]));
  });

  it('filtros combinados (type=all + topicId + tag)', async () => {
    expect(
      sorted(ids(await search({ q: term, topicId: topicP, tag: fTag, pageSize: 100 }))),
    ).toEqual(sorted([qC, cardC]));
  });
});

// ---------- deletadas, edição, paginação, ordem ----------

describe('ciclo de vida, paginação e ordem', () => {
  it('questão deletada não aparece (controle positivo antes)', async () => {
    const term = `${tok}apagada`;
    const q = await single(`q ${term}`, {
      options: [
        { textMd: `opção ${term}`, isCorrect: true },
        { textMd: 'x', isCorrect: false },
      ],
    });
    expect(ids(await qsearch(term))).toEqual([q.id]);
    expect((await h.api('DELETE', `/questions/${q.id}`)).statusCode).toBe(204);
    expect(ids(await qsearch(term))).toEqual([]);
    expect(ids(await search({ q: term, pageSize: 100 }))).toEqual([]);
  });

  it('PATCH do enunciado: acha pelo termo novo e não mais pelo antigo; title acompanha o preview', async () => {
    const oldT = `${tok}velho`;
    const newT = `${tok}novo`;
    const q = await single(`texto ${oldT}`);
    expect(ids(await qsearch(oldT))).toContain(q.id);
    const res = await h.api('PATCH', `/questions/${q.id}`, {
      statementMd: `texto ${newT} ${fx.sfx}`,
    });
    expect(res.statusCode, res.body).toBe(200);
    const after = questionDetailSchema.parse(res.json());
    expect(ids(await qsearch(oldT))).not.toContain(q.id);
    const hit = (await qsearch(newT)).items.find((i) => i.id === q.id);
    expect(hit).toBeDefined();
    expect(hit!.title).toBe(after.preview);
  });

  it('PATCH das alternativas: termo da opção removida some; o da nova aparece', async () => {
    const oldT = `${tok}optvelha`;
    const newT = `${tok}optnova`;
    const q = await single('enunciado neutro', {
      options: [
        { textMd: `opção ${oldT}`, isCorrect: true },
        { textMd: 'fica', isCorrect: false },
      ],
    });
    expect(ids(await qsearch(oldT))).toContain(q.id);
    const keep = q.options.find((o) => o.textMd === 'fica')!;
    const res = await h.api('PATCH', `/questions/${q.id}`, {
      options: [
        { id: keep.id, textMd: 'fica', isCorrect: false },
        { textMd: `opção ${newT}`, isCorrect: true },
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(ids(await qsearch(oldT))).not.toContain(q.id);
    expect(ids(await qsearch(newT))).toContain(q.id);
  });

  it('PATCH de explicação e fonte atualiza o search_text', async () => {
    const oldT = `${tok}expvelha`;
    const newT = `${tok}expnova`;
    const srcT = `${tok}srcnova`;
    const q = await single('enunciado neutro', { explanationMd: oldT, source: 'antiga' });
    const res = await h.api('PATCH', `/questions/${q.id}`, { explanationMd: newT, source: srcT });
    expect(res.statusCode, res.body).toBe(200);
    expect(ids(await qsearch(oldT))).not.toContain(q.id);
    expect(ids(await qsearch(newT))).toContain(q.id);
    expect(ids(await qsearch(srcT))).toContain(q.id);
  });

  it('paginação: 3 questões, pageSize 2 → hasMore true / false; sem repetir', async () => {
    const term = `${tok}pagq`;
    const made = [await single(`a ${term}`), await single(`b ${term}`), await single(`c ${term}`)];
    const p1 = await search({ q: term, type: 'question', pageSize: 2, page: 1 });
    expect(p1.items).toHaveLength(2);
    expect(p1.hasMore).toBe(true);
    expect(p1.page).toBe(1);
    expect(p1.pageSize).toBe(2);
    const p2 = await search({ q: term, type: 'question', pageSize: 2, page: 2 });
    expect(p2.items).toHaveLength(1);
    expect(p2.hasMore).toBe(false);
    expect(sorted([...ids(p1), ...ids(p2)])).toEqual(sorted(made.map((m) => m.id)));
    const p3 = await search({ q: term, type: 'question', pageSize: 2, page: 3 });
    expect(p3.items).toEqual([]);
    expect(p3.hasMore).toBe(false);
    const exact = await search({ q: term, type: 'question', pageSize: 3 });
    expect(exact.items).toHaveLength(3);
    expect(exact.hasMore).toBe(false);
  });

  it('paginação mista (type=all) com questões: hasMore e sem repetir', async () => {
    const term = `${tok}pagmix`;
    const n = await fx.createNote({ title: `n ${term}` });
    const c = await fx.createCard({ frontMd: `c ${term}` });
    const q = await single(`q ${term}`);
    const seen: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const p = await search({ q: term, pageSize: 1, page });
      expect(p.items).toHaveLength(1);
      expect(p.hasMore).toBe(page < 3);
      seen.push(...ids(p));
    }
    expect(sorted(seen)).toEqual(sorted([n.id, c.id, q.id]));
  });

  it('ordem por updatedAt desc (questão editada sobe; misturada com nota)', async () => {
    const term = `${tok}ordem`;
    const a = await single(`a ${term}`);
    await sleep(30);
    const b = await single(`b ${term}`);
    await sleep(30);
    const n = await fx.createNote({ title: `n ${term}` });
    await sleep(30);
    const c = await single(`c ${term}`);
    await sleep(30);
    expect((await h.api('PATCH', `/questions/${a.id}`, { weight: 3 })).statusCode).toBe(200);

    expect(ids(await qsearch(term))).toEqual([a.id, c.id, b.id]);
    const all = await search({ q: term, pageSize: 100 });
    expect(ids(all)).toEqual([a.id, c.id, n.id, b.id]);
    const times = all.items.map((i) => Date.parse(i.updatedAt));
    for (let i = 1; i < times.length; i++) expect(times[i - 1]!).toBeGreaterThanOrEqual(times[i]!);
  });
});
