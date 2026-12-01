import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SM2_INITIAL,
  answerResponseSchema,
  cardReviewsPageSchema,
  dashboardTodaySchema,
  localDayKey,
  localDayRangeUtc,
  queueResponseSchema,
  sm2,
} from '@cortex/shared';
import type { AnswerResponse, CardDetail, QueueResponse, Settings } from '@cortex/shared';
import type { LightMyRequestResponse } from 'fastify';
import { expectIso, setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, ancient, dayKeyOf, readSettings, snapshotSettings } from './helpers/fixtures.js';

// A fila e as settings são GLOBAIS (banco de dev com dados reais). Estratégia:
// - nossos itens são empurrados para a frente da fila (nextReview bem antigo, só nos NOSSOS itens);
// - os limites diários são ajustados relativos a counts.done* e restaurados no afterAll.
let h: Harness;
const fx = new Fixtures(() => h);
let restoreSettings: () => Promise<void> = async () => {};

beforeAll(async () => {
  h = await setupHarness();
  restoreSettings = await snapshotSettings(h);
});

afterAll(async () => {
  if (!h) return;
  await restoreSettings();
  await fx.cleanup();
  await h.close();
});

async function getQueue(limit?: number): Promise<QueueResponse> {
  const res = await h.api('GET', `/review/queue${limit === undefined ? '' : `?limit=${limit}`}`);
  expect(res.statusCode, res.body).toBe(200);
  return queueResponseSchema.parse(res.json());
}

async function patchSettings(body: Partial<Settings>): Promise<void> {
  const res = await h.api('PATCH', '/settings', body);
  expect(res.statusCode, res.body).toBe(200);
}

/** Limites como saldo restante: remNew/remReview = valor pedido. */
async function setRemaining(remNew: number, remReview: number): Promise<QueueResponse['counts']> {
  const { counts } = await getQueue(1);
  await patchSettings({
    dailyNewLimit: counts.doneNew + remNew,
    dailyReviewLimit: counts.doneReview + remReview,
  });
  return counts;
}

function answerRaw(itemId: string, body: unknown): Promise<LightMyRequestResponse> {
  return h.api('POST', `/review/items/${itemId}/answer`, body);
}

async function answer(itemId: string, rating: number, responseMs = 1500): Promise<AnswerResponse> {
  const res = await answerRaw(itemId, { rating, responseMs });
  expect(res.statusCode, res.body).toBe(200);
  return answerResponseSchema.parse(res.json());
}

/** Card basic novo com o item empurrado para a frente dos novos. */
async function frontNew(
  input: Record<string, unknown> = {},
): Promise<{ card: CardDetail; itemId: string }> {
  const card = await fx.createCard(input);
  for (const it of card.items) {
    await h.prisma.reviewItem.update({ where: { id: it.id }, data: { nextReview: ancient() } });
  }
  return { card, itemId: card.items[0]!.id };
}

/** Força um item NOSSO a vencido (state review, nextReview no passado), preservando o SM-2 dado. */
async function forceDue(
  itemId: string,
  sm?: { ease: number; intervalDays: number; repetitions: number },
): Promise<void> {
  await h.prisma.reviewItem.update({
    where: { id: itemId },
    data: { state: 'review', nextReview: ancient(), ...(sm ?? {}) },
  });
}

const itemIds = (q: QueueResponse): string[] => q.items.map((i) => i.itemId);

describe('401 sem cookie (revisão)', () => {
  it('GET /review/queue', async () => {
    const res = await h.anon('GET', '/review/queue');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('POST answer não registra nada', async () => {
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    const res = await h.anon('POST', `/review/items/${itemId}/answer`, {
      rating: 4,
      responseMs: 10,
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
    expect(await h.prisma.cardReview.count({ where: { reviewItemId: itemId } })).toBe(0);
    expect((await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } })).state).toBe(
      'new',
    );
  });
});

describe('GET /review/queue', () => {
  it('shape {day, counts, items}; day = dia local no fuso das settings; limites refletem settings', async () => {
    const s = await readSettings(h);
    const k1 = localDayKey(new Date(), s.timezone);
    const q = await getQueue();
    const k2 = localDayKey(new Date(), s.timezone);
    expect([k1, k2]).toContain(q.day);
    expect(q.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(q.counts.newLimit).toBe(s.dailyNewLimit);
    expect(q.counts.reviewLimit).toBe(s.dailyReviewLimit);
    for (const k of ['due', 'new', 'doneReview', 'doneNew'] as const) {
      expect(q.counts[k]).toBeGreaterThanOrEqual(0);
    }
    expect(q.items.length).toBeLessThanOrEqual(50);
    for (const it of q.items) expect(['new', 'review']).toContain(it.state);
  });

  it('limit=1 → no máximo 1 item', async () => {
    await setRemaining(5, 5);
    expect((await getQueue(1)).items.length).toBeLessThanOrEqual(1);
  });

  it.each(['limit=0', 'limit=51', 'limit=abc', 'limit=1.5'])('400: %s', async (q) => {
    expect((await h.api('GET', `/review/queue?${q}`)).statusCode).toBe(400);
  });

  it('item novo aparece com state new, type, cardId e frontMd/backMd do card', async () => {
    const { card, itemId } = await frontNew({ backMd: `verso ${fx.sfx}` });
    await setRemaining(5, 0);
    const q = await getQueue();
    const it = q.items.find((i) => i.itemId === itemId);
    expect(it).toBeDefined();
    expect(it!.state).toBe('new');
    expect(it!.cardId).toBe(card.id);
    expect(it!.variant).toBe('fwd');
    expect(it!.type).toBe('basic');
    expect(it!.frontMd).toBe(card.frontMd);
    expect(it!.backMd).toBe(card.backMd);
  });

  it('reversible: fwd e rev entram como itens independentes', async () => {
    const { card } = await frontNew({ type: 'reversible', backMd: 'verso' });
    await setRemaining(5, 0);
    const q = await getQueue();
    const mine = q.items.filter((i) => i.cardId === card.id);
    expect(mine.map((i) => i.variant).sort()).toEqual(['fwd', 'rev']);
  });

  it('dailyNewLimit = doneNew → nenhum item new; doneNew+1 → no máximo 1', async () => {
    const { itemId } = await frontNew();
    await setRemaining(0, 0);
    let q = await getQueue();
    expect(q.items.filter((i) => i.state === 'new')).toEqual([]);
    expect(itemIds(q)).not.toContain(itemId);

    await setRemaining(1, 0);
    q = await getQueue();
    const news = q.items.filter((i) => i.state === 'new');
    expect(news.length).toBeLessThanOrEqual(1);
    expect(itemIds(q)).toContain(itemId);
  });

  it('dailyNewLimit = 0 → nenhum novo', async () => {
    await frontNew();
    await patchSettings({ dailyNewLimit: 0 });
    const q = await getQueue();
    expect(q.counts.newLimit).toBe(0);
    expect(q.items.filter((i) => i.state === 'new')).toEqual([]);
  });

  it('dailyReviewLimit = doneReview → nenhum vencido; doneReview+1 → o nosso vencido aparece', async () => {
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    await forceDue(itemId, { ease: 2.5, intervalDays: 1, repetitions: 1 });

    await setRemaining(0, 0);
    let q = await getQueue();
    expect(q.items.filter((i) => i.state === 'review')).toEqual([]);
    expect(itemIds(q)).not.toContain(itemId);

    await setRemaining(0, 1);
    q = await getQueue();
    expect(q.items.filter((i) => i.state === 'review').length).toBeLessThanOrEqual(1);
    const it = q.items.find((i) => i.itemId === itemId);
    expect(it).toBeDefined();
    expect(it!.state).toBe('review');
  });

  it('revisões vêm antes dos novos', async () => {
    const due = await fx.createCard();
    await forceDue(due.items[0]!.id, { ease: 2.5, intervalDays: 1, repetitions: 1 });
    const { itemId: newId } = await frontNew();
    await setRemaining(3, 3);
    const q = await getQueue();
    expect(itemIds(q)).toContain(due.items[0]!.id);
    expect(itemIds(q)).toContain(newId);
    const lastReview = q.items.map((i) => i.state).lastIndexOf('review');
    const firstNew = q.items.map((i) => i.state).indexOf('new');
    expect(lastReview).toBeLessThan(firstNew);
  });

  it('item review com nextReview depois do fim do dia local não entra', async () => {
    const s = await readSettings(h);
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    const dayEnd = localDayRangeUtc(localDayKey(new Date(), s.timezone), s.timezone).end;
    await h.prisma.reviewItem.update({
      where: { id: itemId },
      data: {
        state: 'review',
        intervalDays: 3,
        repetitions: 2,
        nextReview: new Date(dayEnd.getTime() + 3_600_000),
      },
    });
    await setRemaining(5, 50);
    expect(itemIds(await getQueue())).not.toContain(itemId);
  });

  it('suspenso, arquivado e deletado não entram (controle positivo antes)', async () => {
    const a = await frontNew();
    const b = await frontNew();
    const c = await frontNew();
    await setRemaining(10, 0);
    const before = itemIds(await getQueue());
    expect(before).toEqual(expect.arrayContaining([a.itemId, b.itemId, c.itemId]));

    expect((await h.api('POST', `/cards/${a.card.id}/suspend`)).statusCode).toBe(200);
    expect((await h.api('POST', `/cards/${b.card.id}/archive`)).statusCode).toBe(200);
    expect((await h.api('DELETE', `/cards/${c.card.id}`)).statusCode).toBe(204);
    const after = itemIds(await getQueue());
    expect(after).not.toContain(a.itemId);
    expect(after).not.toContain(b.itemId);
    expect(after).not.toContain(c.itemId);
  });

  it('dashboard: pendentes já descontam os limites (saldo 0 → 0; saldo 2 → ≤ 2)', async () => {
    await frontNew();
    await frontNew();
    await frontNew();
    await setRemaining(0, 0);
    let res = await h.api('GET', '/dashboard/today');
    expect(res.statusCode).toBe(200);
    let d = dashboardTodaySchema.parse(res.json());
    expect(d.pending).toEqual({ review: 0, new: 0, total: 0 });

    await setRemaining(2, 0);
    res = await h.api('GET', '/dashboard/today');
    d = dashboardTodaySchema.parse(res.json());
    expect(d.pending.new).toBeLessThanOrEqual(2);
    expect(d.pending.new).toBeGreaterThanOrEqual(1);
    expect(d.pending.review).toBe(0);
    expect(d.pending.total).toBe(d.pending.new);
  });

  it('variante cloze removida não entra; a restante entra', async () => {
    const { card } = await frontNew({ type: 'cloze', frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    const c2 = card.items.find((i) => i.variant === 'c2')!.id;
    const c1 = card.items.find((i) => i.variant === 'c1')!.id;
    expect(
      (await h.api('PATCH', `/cards/${card.id}`, { frontMd: `${fx.sfx} {{c1::a}}` })).statusCode,
    ).toBe(200);
    await setRemaining(5, 0);
    const q = itemIds(await getQueue());
    expect(q).toContain(c1);
    expect(q).not.toContain(c2);
  });
});

describe('POST /review/items/:itemId/answer', () => {
  it('novo + rating 4 → review, interval 1, repetitions 1, ease 2.5, nextReview em (agora, agora+25h]', async () => {
    const { itemId } = await frontNew();
    const t0 = Date.now();
    const r = await answer(itemId, 4);
    expect(r.item.id).toBe(itemId);
    expect(r.item.state).toBe('review');
    expect(r.item.intervalDays).toBe(1);
    expect(r.item.repetitions).toBe(1);
    expect(r.item.ease).toBe(2.5);
    expectIso(r.item.nextReview);
    const nr = Date.parse(r.item.nextReview);
    expect(nr).toBeGreaterThan(t0);
    expect(nr).toBeLessThanOrEqual(Date.now() + 25 * 3_600_000);

    const exp = sm2(SM2_INITIAL, 4, new Date());
    expect([r.item.ease, r.item.intervalDays, r.item.repetitions]).toEqual([
      exp.ease,
      exp.intervalDays,
      exp.repetitions,
    ]);

    const row = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(row.state).toBe('review');
    expect(row.lastReviewedAt).not.toBeNull();
    expect(row.lastReviewedAt!.getTime()).toBeGreaterThanOrEqual(t0 - 60_000);
  });

  it('respondido sai da fila (controle positivo antes)', async () => {
    const { itemId } = await frontNew();
    // remReview 0: vencidos reais do usuário não ocupam o lote antes do nosso novo.
    await setRemaining(5, 0);
    expect(itemIds(await getQueue())).toContain(itemId);
    await answer(itemId, 4);
    expect(itemIds(await getQueue())).not.toContain(itemId);
    // nem como vencido (nextReview ≈ amanhã ≥ fim do dia local)
    await setRemaining(5, 50);
    expect(itemIds(await getQueue())).not.toContain(itemId);
  });

  it('rating 1 em item novo → repetitions 0, interval 1, ease 1.96, state review', async () => {
    const { itemId } = await frontNew();
    const r = await answer(itemId, 1);
    expect(r.item.repetitions).toBe(0);
    expect(r.item.intervalDays).toBe(1);
    expect(r.item.ease).toBeCloseTo(1.96, 5);
    expect(r.item.state).toBe('review');
  });

  it.each([
    [3, 2.36],
    [5, 2.6],
  ])('rating %d em item novo → ease %d, interval 1, repetitions 1', async (rating, ease) => {
    const { itemId } = await frontNew();
    const r = await answer(itemId, rating);
    expect(r.item.ease).toBeCloseTo(ease, 5);
    expect(r.item.intervalDays).toBe(1);
    expect(r.item.repetitions).toBe(1);
  });

  it('sequência SM-2 com o item forçado a vencido: 4 → 1d, 4 → 6d, 4 → 15d; histórico com intervalBefore/After', async () => {
    const { card, itemId } = await frontNew();
    const r1 = await answer(itemId, 4, 1000);
    await forceDue(itemId);
    const r2 = await answer(itemId, 4, 2000);
    expect(r2.item.intervalDays).toBe(6);
    expect(r2.item.repetitions).toBe(2);
    expect(r2.item.ease).toBe(2.5);
    const nr2 = Date.parse(r2.item.nextReview);
    expect(nr2).toBeGreaterThan(Date.now() + 5 * 86_400_000);
    expect(nr2).toBeLessThanOrEqual(Date.now() + 6 * 86_400_000 + 3_600_000);

    await forceDue(itemId);
    const r3 = await answer(itemId, 4, 3000);
    expect(r3.item.intervalDays).toBe(15);
    expect(r3.item.repetitions).toBe(3);

    const res = await h.api('GET', `/cards/${card.id}/reviews`);
    expect(res.statusCode).toBe(200);
    const hist = cardReviewsPageSchema.parse(res.json());
    expect(hist.total).toBe(3);
    const byMs = new Map(hist.items.map((e) => [e.responseMs, e]));
    expect(byMs.get(1000)).toMatchObject({
      rating: 4,
      variant: 'fwd',
      intervalBefore: 0,
      intervalAfter: 1,
    });
    expect(byMs.get(2000)).toMatchObject({
      rating: 4,
      variant: 'fwd',
      intervalBefore: 1,
      intervalAfter: 6,
    });
    expect(byMs.get(3000)).toMatchObject({
      rating: 4,
      variant: 'fwd',
      intervalBefore: 6,
      intervalAfter: 15,
    });
    for (const e of hist.items) expectIso(e.reviewedAt);
    expect(r1.item.intervalDays).toBe(1);
  });

  it('errar um item maduro (rating 1) zera repetitions e agenda para amanhã', async () => {
    const { itemId } = await frontNew();
    await answer(itemId, 4);
    await forceDue(itemId, { ease: 2.5, intervalDays: 15, repetitions: 3 });
    const r = await answer(itemId, 1);
    expect(r.item.repetitions).toBe(0);
    expect(r.item.intervalDays).toBe(1);
    expect(r.item.ease).toBeCloseTo(1.96, 5);
    expect(r.item.state).toBe('review');
  });

  it('variante rev de um reversible é registrada com variant rev', async () => {
    const { card } = await frontNew({ type: 'reversible', backMd: 'b' });
    const rev = card.items.find((i) => i.variant === 'rev')!;
    await answer(rev.id, 3, 777);
    const hist = cardReviewsPageSchema.parse(
      (await h.api('GET', `/cards/${card.id}/reviews`)).json(),
    );
    expect(hist.items).toHaveLength(1);
    expect(hist.items[0]).toMatchObject({ variant: 'rev', rating: 3, responseMs: 777 });
    // o fwd segue intocado
    const fwd = await h.prisma.reviewItem.findUniqueOrThrow({
      where: { id: card.items.find((i) => i.variant === 'fwd')!.id },
    });
    expect(fwd.state).toBe('new');
    expect(fwd.repetitions).toBe(0);
  });

  it('card_review no banco: was_new true na 1ª resposta e false na 2ª; study_day = dia local do fuso das settings', async () => {
    const s = await readSettings(h);
    const { itemId } = await frontNew();
    const k1 = localDayKey(new Date(), s.timezone);
    await answer(itemId, 4, 1234);
    await forceDue(itemId);
    await answer(itemId, 5, 4321);
    const k2 = localDayKey(new Date(), s.timezone);
    const rows = await h.prisma.cardReview.findMany({ where: { reviewItemId: itemId } });
    expect(rows).toHaveLength(2);
    const first = rows.find((r) => r.responseMs === 1234)!;
    const second = rows.find((r) => r.responseMs === 4321)!;
    expect(first.wasNew).toBe(true);
    expect(second.wasNew).toBe(false);
    for (const r of rows) expect([k1, k2]).toContain(dayKeyOf(r.studyDay));
    expect(first.intervalBefore).toBe(0);
    expect(first.intervalAfter).toBe(1);
    expect(first.rating).toBe(4);
  });

  it('study_day segue o fuso das settings (fuso em que o dia local difere do atual)', async () => {
    const s = await readSettings(h);
    const now = new Date();
    const cur = localDayKey(now, s.timezone);
    const tz = ['Pacific/Kiritimati', 'Etc/GMT+12'].find((z) => localDayKey(now, z) !== cur);
    expect(tz).toBeDefined();
    const { itemId } = await frontNew();
    try {
      await patchSettings({ timezone: tz! });
      const k1 = localDayKey(new Date(), tz!);
      await answer(itemId, 4);
      const k2 = localDayKey(new Date(), tz!);
      const row = await h.prisma.cardReview.findFirstOrThrow({ where: { reviewItemId: itemId } });
      expect([k1, k2]).toContain(dayKeyOf(row.studyDay));
    } finally {
      await patchSettings({ timezone: s.timezone });
    }
  });

  it('responseMs é limitado a 300 000 no service (aceita até 3 600 000 na entrada)', async () => {
    const { card, itemId } = await frontNew();
    await answer(itemId, 4, 3_600_000);
    const row = await h.prisma.cardReview.findFirstOrThrow({ where: { reviewItemId: itemId } });
    expect(row.responseMs).toBe(300_000);
    const hist = cardReviewsPageSchema.parse(
      (await h.api('GET', `/cards/${card.id}/reviews`)).json(),
    );
    expect(hist.items[0]!.responseMs).toBe(300_000);
  });

  it('responseMs 0 é aceito', async () => {
    const { itemId } = await frontNew();
    await answer(itemId, 4, 0);
  });

  it('counts.doneNew e doneReview crescem após responder (delta)', async () => {
    await setRemaining(5, 5);
    const before = (await getQueue(1)).counts;
    const { itemId: n } = await frontNew();
    await answer(n, 4);
    const mid = (await getQueue(1)).counts;
    expect(mid.doneNew).toBeGreaterThanOrEqual(before.doneNew + 1);

    const d = await fx.createCard();
    await forceDue(d.items[0]!.id, { ease: 2.5, intervalDays: 1, repetitions: 1 });
    await answer(d.items[0]!.id, 4);
    const after = (await getQueue(1)).counts;
    expect(after.doneReview).toBeGreaterThanOrEqual(mid.doneReview + 1);
  });

  describe('validação → 400 e nada é gravado', () => {
    let itemId = '';
    beforeAll(async () => {
      itemId = (await frontNew()).itemId;
    });

    it.each([
      ['rating 2', { rating: 2, responseMs: 10 }],
      ['rating 0', { rating: 0, responseMs: 10 }],
      ['rating 6', { rating: 6, responseMs: 10 }],
      ['rating 4.5', { rating: 4.5, responseMs: 10 }],
      ['rating "4"', { rating: '4', responseMs: 10 }],
      ['rating null', { rating: null, responseMs: 10 }],
      ['sem rating', { responseMs: 10 }],
      ['responseMs negativo', { rating: 4, responseMs: -1 }],
      ['responseMs > 3 600 000', { rating: 4, responseMs: 3_600_001 }],
      ['responseMs fracionário', { rating: 4, responseMs: 1.5 }],
      ['responseMs string', { rating: 4, responseMs: '100' }],
      ['sem responseMs', { rating: 4 }],
    ])('%s', async (_l, body) => {
      const res = await answerRaw(itemId, body);
      expect(res.statusCode).toBe(400);
      expect(await h.prisma.cardReview.count({ where: { reviewItemId: itemId } })).toBe(0);
      const row = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
      expect(row.state).toBe('new');
      expect(row.repetitions).toBe(0);
    });
  });

  it('item inexistente → 404 not_found; itemId malformado → 400', async () => {
    const r = await answerRaw(randomUUID(), { rating: 4, responseMs: 10 });
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ error: 'not_found' });
    expect((await answerRaw('abc', { rating: 4, responseMs: 10 })).statusCode).toBe(400);
  });

  it.each([
    ['suspenso', 'suspend'],
    ['arquivado', 'archive'],
  ])('%s → 409 item_not_reviewable e nada é gravado', async (_l, act) => {
    const { card, itemId } = await frontNew();
    expect((await h.api('POST', `/cards/${card.id}/${act}`)).statusCode).toBe(200);
    const res = await answerRaw(itemId, { rating: 4, responseMs: 10 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'item_not_reviewable' });
    expect(await h.prisma.cardReview.count({ where: { reviewItemId: itemId } })).toBe(0);
  });

  it('item de card deletado → 409 item_not_reviewable', async () => {
    const { card, itemId } = await frontNew();
    expect((await h.api('DELETE', `/cards/${card.id}`)).statusCode).toBe(204);
    const res = await answerRaw(itemId, { rating: 4, responseMs: 10 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'item_not_reviewable' });
    expect(await h.prisma.cardReview.count({ where: { reviewItemId: itemId } })).toBe(0);
  });

  it('variante cloze removida (item deletado) → 409 item_not_reviewable', async () => {
    const { card } = await frontNew({ type: 'cloze', frontMd: `${fx.sfx} {{c1::a}} {{c2::b}}` });
    const c2 = card.items.find((i) => i.variant === 'c2')!.id;
    await h.api('PATCH', `/cards/${card.id}`, { frontMd: `${fx.sfx} {{c1::a}}` });
    const res = await answerRaw(c2, { rating: 4, responseMs: 10 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'item_not_reviewable' });
  });

  it('duas respostas concorrentes ao mesmo item novo → uma 200 e uma 409; um único card_review', async () => {
    const { card, itemId } = await frontNew();
    const results = await Promise.all([
      answerRaw(itemId, { rating: 4, responseMs: 100 }),
      answerRaw(itemId, { rating: 4, responseMs: 100 }),
    ]);
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409]);
    const loser = results.find((r) => r.statusCode === 409)!;
    expect(['stale_item', 'item_not_reviewable', 'item_not_due']).toContain(
      (loser.json() as { error: string }).error,
    );
    expect(await h.prisma.cardReview.count({ where: { reviewItemId: itemId } })).toBe(1);
    const row = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(row.repetitions).toBe(1);
    expect(row.intervalDays).toBe(1);
    const hist = cardReviewsPageSchema.parse(
      (await h.api('GET', `/cards/${card.id}/reviews`)).json(),
    );
    expect(hist.total).toBe(1);
  });

  it('cinco respostas concorrentes (ratings diferentes) → exatamente uma 200; estado = o do vencedor', async () => {
    const { itemId } = await frontNew();
    const ratings = [1, 3, 4, 5, 4];
    const results = await Promise.all(
      ratings.map((rating) => answerRaw(itemId, { rating, responseMs: 50 })),
    );
    const ok = results.filter((r) => r.statusCode === 200);
    expect(ok).toHaveLength(1);
    for (const r of results.filter((x) => x.statusCode !== 200)) {
      expect(r.statusCode).toBe(409);
      expect(['stale_item', 'item_not_reviewable', 'item_not_due']).toContain(
        (r.json() as { error: string }).error,
      );
    }
    const reviews = await h.prisma.cardReview.findMany({ where: { reviewItemId: itemId } });
    expect(reviews).toHaveLength(1);
    const won = answerResponseSchema.parse(ok[0]!.json());
    const row = await h.prisma.reviewItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(row.repetitions).toBe(won.item.repetitions);
    expect(row.ease).toBeCloseTo(won.item.ease, 5);
    const exp = sm2(SM2_INITIAL, reviews[0]!.rating as 1 | 3 | 4 | 5, new Date());
    expect(won.item.ease).toBeCloseTo(exp.ease, 5);
  });
});
