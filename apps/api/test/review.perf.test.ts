import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHarness, type Harness } from './helpers/session.js';

const TOTAL = 30_000;
const BATCH = 250;

// Só com PERF=1: semeia 30k itens vencidos e mede fila e COUNTs.
describe.runIf(process.env.PERF)('performance da fila de revisão (30k itens)', () => {
  let h: Harness;
  // Marca nos cards semeados: a limpeza apaga apenas o que este teste criou.
  const marker = `perf-${randomUUID()}`;

  beforeAll(async () => {
    h = await setupHarness();
    const past = new Date(Date.now() - 3 * 86_400_000);
    for (let i = 0; i < TOTAL; i += BATCH) {
      const ids = Array.from({ length: Math.min(BATCH, TOTAL - i) }, () => randomUUID());
      await h.prisma.card.createMany({
        data: ids.map((id) => ({
          id,
          userId: h.userId,
          type: 'basic',
          frontMd: `front ${marker}`,
          backMd: 'back',
          preview: marker,
        })),
      });
      await h.prisma.reviewItem.createMany({
        data: ids.map((cardId, k) => ({
          userId: h.userId,
          cardId,
          variant: 'fwd',
          state: 'review',
          intervalDays: 3,
          repetitions: 2,
          nextReview: new Date(past.getTime() + (i + k) * 1000),
        })),
      });
    }
  }, 600_000);

  afterAll(async () => {
    // FK com cascade: apagar os cards leva os itens.
    await h.prisma.card.deleteMany({ where: { preview: marker } });
    await h.close();
  }, 600_000);

  it('fila < 1 s e COUNTs < 300 ms', async () => {
    await h.api('GET', '/review/queue'); // aquece pool e plano

    let t = performance.now();
    const res = await h.api('GET', '/review/queue');
    const queueMs = performance.now() - t;
    expect(res.statusCode).toBe(200);
    expect(res.json().items.length).toBeGreaterThan(0);
    expect(res.json().items.length).toBeLessThanOrEqual(50);

    const dayEnd = new Date(Date.now() + 86_400_000);
    t = performance.now();
    const due = await h.prisma.reviewItem.count({
      where: { state: 'review', deletedAt: null, nextReview: { lt: dayEnd } },
    });
    const dueCountMs = performance.now() - t;
    expect(due).toBeGreaterThanOrEqual(TOTAL);

    t = performance.now();
    await h.prisma.cardReview.groupBy({
      by: ['wasNew'],
      where: { studyDay: new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) },
      _count: { _all: true },
    });
    const doneCountMs = performance.now() - t;

    console.log(
      `perf: fila=${queueMs.toFixed(0)}ms countDue=${dueCountMs.toFixed(0)}ms countDone=${doneCountMs.toFixed(0)}ms`,
    );
    expect(queueMs).toBeLessThan(1000);
    expect(dueCountMs).toBeLessThan(300);
    expect(doneCountMs).toBeLessThan(300);
  }, 60_000);
});
