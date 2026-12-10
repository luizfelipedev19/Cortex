import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

type Coll = { id: string; name: string; total: number; unanswered: number; attempts: number; correct: number };
type Listing = { items: Coll[]; uncollected: number; total: number };
const listing = async (u: { api: Harness['api'] }) => (await u.api('GET', '/question-collections')).json() as Listing;

const mkQ = async (u: { api: Harness['api'] }, text: string, extra: Record<string, unknown> = {}) =>
  ((await u.api('POST', '/questions', { type: 'true_false', statementMd: text, correctAnswer: true, ...extra })).json() as { id: string; options: { id: string; textMd: string }[] });

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});
afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('coleções de questões', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/question-collections')).statusCode).toBe(401);
    expect((await h.anon('POST', '/questions/bulk', { action: 'delete', ids: ['9f0b3a8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'] })).statusCode).toBe(401);
  });

  it('cria, renomeia, move questões, filtra e apaga mantendo as questões', async () => {
    const name = uniq('Linux');
    const c = (await h.api('POST', '/question-collections', { name })).json() as Coll;
    expect(c.name).toBe(name);
    const q1 = await mkQ(h, uniq('Q1 sudo'));
    const q2 = await mkQ(h, uniq('Q2 kill'));
    const q3 = await mkQ(h, uniq('Q3 solta'));

    const move = await h.api('POST', '/questions/bulk', { action: 'move', ids: [q1.id, q2.id], collectionId: c.id });
    expect(move.json()).toEqual({ affected: 2 });

    const l = await listing(h);
    const mine = l.items.find((x) => x.id === c.id)!;
    expect(mine.total).toBe(2);
    expect(mine.unanswered).toBe(2);
    expect(l.uncollected).toBeGreaterThanOrEqual(1);

    const inColl = (await h.api('GET', `/questions?collectionId=${c.id}`)).json() as { items: { id: string; collectionId: string }[]; total: number };
    expect(inColl.items.map((i) => i.id).sort()).toEqual([q1.id, q2.id].sort());
    expect(inColl.items.every((i) => i.collectionId === c.id)).toBe(true);
    const none = (await h.api('GET', '/questions?collectionId=none&pageSize=100')).json() as { items: { id: string }[] };
    expect(none.items.map((i) => i.id)).toContain(q3.id);
    expect(none.items.map((i) => i.id)).not.toContain(q1.id);

    expect((await h.api('PATCH', `/question-collections/${c.id}`, { name: 'Linux renomeada' })).statusCode).toBe(204);
    expect((await listing(h)).items.find((x) => x.id === c.id)!.name).toBe('Linux renomeada');

    expect((await h.api('DELETE', `/question-collections/${c.id}`)).statusCode).toBe(204);
    const after = (await h.api('GET', `/questions/${q1.id}`)).json() as { collectionId: string | null };
    expect(after.collectionId).toBeNull(); // a questão continua existindo
  });

  it('busca por texto e filtros de situação', async () => {
    const tag = uniq('zzbuscaunica').replace(/-/g, '');
    const a = await mkQ(h, `Pergunta sobre ${tag} no terminal`);
    await mkQ(h, uniq('Outra coisa'));
    const found = (await h.api('GET', `/questions?q=${tag}`)).json() as { items: { id: string }[] };
    expect(found.items.map((i) => i.id)).toEqual([a.id]);
    // acentos e maiúsculas não atrapalham
    const found2 = (await h.api('GET', `/questions?q=${encodeURIComponent(tag.toUpperCase())}`)).json() as { items: { id: string }[] };
    expect(found2.items).toHaveLength(1);

    // responde errado e confere "missed"/"unanswered"
    const wrong = a.options.find((o) => o.textMd === 'Falso')!.id;
    const att = await h.api('POST', `/questions/${a.id}/attempts`, { attemptId: crypto.randomUUID(), version: 1, selectedOptionIds: [wrong], responseMs: 1000 });
    expect(att.statusCode, att.body).toBe(201);
    const missed = (await h.api('GET', `/questions?status=missed&q=${tag}`)).json() as { items: { id: string }[] };
    expect(missed.items.map((i) => i.id)).toEqual([a.id]);
    const unanswered = (await h.api('GET', `/questions?status=unanswered&q=${tag}`)).json() as { items: unknown[] };
    expect(unanswered.items).toHaveLength(0);
    expect((await h.api('GET', '/questions?status=bogus')).statusCode).toBe(400);
  });

  it('exclui em lote e outra conta não consegue mexer nas suas questões nem coleções', async () => {
    const q = await mkQ(h, uniq('lote'));
    const mine = (await h.api('POST', '/question-collections', { name: uniq('minha') })).json() as Coll;
    // B tenta mover/excluir questão de A e usar a coleção de A
    expect((await b.api('POST', '/questions/bulk', { action: 'delete', ids: [q.id] })).json()).toEqual({ affected: 0 });
    expect((await b.api('POST', '/questions/bulk', { action: 'move', ids: [q.id], collectionId: mine.id })).statusCode).toBe(400);
    expect((await b.api('PATCH', `/question-collections/${mine.id}`, { name: 'roubada' })).statusCode).toBe(404);
    expect((await b.api('DELETE', `/question-collections/${mine.id}`)).statusCode).toBe(404);
    expect((await listing(b)).items.some((c) => c.id === mine.id)).toBe(false);
    expect((await h.api('GET', `/questions/${q.id}`)).statusCode).toBe(200);

    expect((await h.api('POST', '/questions/bulk', { action: 'delete', ids: [q.id] })).json()).toEqual({ affected: 1 });
    expect((await h.api('GET', `/questions/${q.id}`)).statusCode).toBe(404);
    // validação
    expect((await h.api('POST', '/questions/bulk', { action: 'delete', ids: [] })).statusCode).toBe(400);
    expect((await h.api('POST', '/question-collections', { name: '  ' })).statusCode).toBe(400);
    await h.api('DELETE', `/question-collections/${mine.id}`);
  });
});
