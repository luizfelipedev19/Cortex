import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dashboardTodaySchema, localDayKey } from '@cortex/shared';
import type { DashboardToday } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';
import { Fixtures, readSettings } from './helpers/fixtures.js';

// Banco compartilhado: só deltas. Não semeamos card_reviews em dias passados (mexeria na streak real);
// a lógica de streak é coberta pelos testes puros de lib/streak no shared.
let h: Harness;
const fx = new Fixtures(() => h);

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  await fx.cleanup();
  await h.close();
});

async function today(): Promise<DashboardToday> {
  const res = await h.api('GET', '/dashboard/today');
  expect(res.statusCode, res.body).toBe(200);
  const body = res.json() as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual([
    'attemptsToday',
    'day',
    'pending',
    'planDoneToday',
    'reviewsToday',
    'streak',
    'studiedMs',
    'studyGoal',
    'xp',
  ]);
  return dashboardTodaySchema.parse(body);
}

describe('401 sem cookie (dashboard)', () => {
  it('GET /dashboard/today', async () => {
    const res = await h.anon('GET', '/dashboard/today');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });
});

describe('GET /dashboard/today', () => {
  it('shape; day = dia local no fuso das settings; pending.total = review + new; não negativos', async () => {
    const s = await readSettings(h);
    const k1 = localDayKey(new Date(), s.timezone);
    const d = await today();
    const k2 = localDayKey(new Date(), s.timezone);
    expect([k1, k2]).toContain(d.day);
    expect(d.pending.total).toBe(d.pending.review + d.pending.new);
    for (const v of [d.pending.review, d.pending.new, d.studiedMs, d.reviewsToday, d.streak]) {
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('após responder 1 item: reviewsToday +1, studiedMs + responseMs (deltas), streak ≥ 1', async () => {
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    const responseMs = 4321;

    const before = await today();
    const res = await h.api('POST', `/review/items/${itemId}/answer`, { rating: 4, responseMs });
    expect(res.statusCode, res.body).toBe(200);
    const after = await today();

    // Outros arquivos podem responder itens em paralelo: delta mínimo, não exato.
    expect(after.reviewsToday).toBeGreaterThanOrEqual(before.reviewsToday + 1);
    expect(after.studiedMs).toBeGreaterThanOrEqual(before.studiedMs + responseMs);
    expect(after.streak).toBeGreaterThanOrEqual(1);
    expect(after.streak).toBeGreaterThanOrEqual(before.streak);
    expect(after.pending.total).toBe(after.pending.review + after.pending.new);
  });

  it('a resposta conta no dia de hoje: card_review gravado com study_day = day do dashboard', async () => {
    const c = await fx.createCard();
    const itemId = c.items[0]!.id;
    const res = await h.api('POST', `/review/items/${itemId}/answer`, {
      rating: 3,
      responseMs: 10,
    });
    expect(res.statusCode).toBe(200);
    const d = await today();
    const row = await h.prisma.cardReview.findFirstOrThrow({ where: { reviewItemId: itemId } });
    expect(row.studyDay.toISOString().slice(0, 10)).toBe(d.day);
  });

  it('studiedMs soma o responseMs já limitado (300 000), não o bruto', async () => {
    const c = await fx.createCard();
    const before = await today();
    const res = await h.api('POST', `/review/items/${c.items[0]!.id}/answer`, {
      rating: 4,
      responseMs: 3_600_000,
    });
    expect(res.statusCode).toBe(200);
    const after = await today();
    expect(after.studiedMs - before.studiedMs).toBeGreaterThanOrEqual(300_000);
    // Só seria ≥ 3 600 000 se o cap não fosse aplicado (ou se outro arquivo somasse 55 min no intervalo).
    expect(after.studiedMs - before.studiedMs).toBeLessThan(3_600_000);
  });
});
