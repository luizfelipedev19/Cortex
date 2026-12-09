import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attemptResultSchema, cardsPageSchema, topicSchema, trackSchema } from '@cortex/shared';
import { setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
let trackId = '';
let topicId = '';

interface Q {
  id: string;
  version: number;
  options: { id: string; isCorrect: boolean }[];
}

async function mkQuestion(extra: Record<string, unknown> = {}): Promise<Q> {
  const res = await h.api('POST', '/questions', {
    type: 'single',
    statementMd: uniq('Qual serviço guarda objetos?'),
    explanationMd: 'S3 guarda objetos.',
    topicId,
    options: [
      { textMd: 'Amazon S3', isCorrect: true },
      { textMd: 'Amazon EBS', isCorrect: false },
      { textMd: 'AWS Lambda', isCorrect: false },
    ],
    ...extra,
  });
  expect(res.statusCode).toBe(201);
  return res.json() as Q;
}

const answer = (q: Q, pick: 'right' | 'wrong', attemptId: string = randomUUID()) =>
  h.api('POST', `/questions/${q.id}/attempts`, {
    attemptId,
    version: q.version,
    selectedOptionIds: [q.options.find((o) => o.isCorrect === (pick === 'right'))!.id],
    responseMs: 1000,
  });

async function errorCards(q: Q) {
  const res = await h.api('GET', `/cards?topicId=${topicId}&tag=erro&pageSize=100`);
  const page = cardsPageSchema.parse(res.json());
  const rows = await h.prisma.card.findMany({
    where: { sourceQuestionId: q.id, deletedAt: null },
    select: { id: true, frontMd: true, backMd: true, topicId: true },
  });
  return { page, rows };
}

beforeAll(async () => {
  h = await setupHarness();
  trackId = trackSchema.parse((await h.api('POST', '/tracks', { name: uniq('ec') })).json()).id;
  topicId = topicSchema.parse((await h.api('POST', '/topics', { trackId, name: 'Armazenamento' })).json()).id;
  await h.api('PATCH', '/settings', { autoCardOnWrong: true });
});

afterAll(async () => {
  if (!h) return;
  await h.api('PATCH', '/settings', { autoCardOnWrong: true });
  const ids = (await h.prisma.question.findMany({ where: { topicId }, select: { id: true } })).map((q) => q.id);
  const cards = await h.prisma.card.findMany({ where: { sourceQuestionId: { in: ids } }, select: { id: true } });
  await h.prisma.reviewItem.deleteMany({ where: { cardId: { in: cards.map((c) => c.id) } } });
  await h.prisma.cardTag.deleteMany({ where: { cardId: { in: cards.map((c) => c.id) } } });
  await h.prisma.card.deleteMany({ where: { id: { in: cards.map((c) => c.id) } } });
  await h.api('DELETE', `/tracks/${trackId}`);
  await h.close();
});

describe('erro vira card', () => {
  it('errar cria um card com enunciado, alternativas, resposta e tag "erro"', async () => {
    const q = await mkQuestion();
    const res = await answer(q, 'wrong');
    expect(res.statusCode).toBe(201);
    expect(attemptResultSchema.parse(res.json()).errorCardCreated).toBe(true);

    const { rows } = await errorCards(q);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.topicId).toBe(topicId);
    expect(rows[0]!.frontMd).toContain('A) Amazon S3');
    expect(rows[0]!.backMd).toContain('**Resposta:** A');
    expect(rows[0]!.backMd).toContain('S3 guarda objetos.');
  });

  it('errar de novo não duplica; repetir a mesma tentativa também não', async () => {
    const q = await mkQuestion();
    const attemptId = randomUUID();
    expect(attemptResultSchema.parse((await answer(q, 'wrong', attemptId)).json()).errorCardCreated).toBe(true);

    const again = await answer(q, 'wrong');
    expect(attemptResultSchema.parse(again.json()).errorCardCreated).toBe(false);

    const replay = await answer(q, 'wrong', attemptId);
    expect(replay.statusCode).toBe(200);
    expect(attemptResultSchema.parse(replay.json()).errorCardCreated).toBe(false);
    expect((await errorCards(q)).rows).toHaveLength(1);
  });

  it('acertar não cria card', async () => {
    const q = await mkQuestion();
    const res = await answer(q, 'right');
    expect(attemptResultSchema.parse(res.json()).errorCardCreated).toBe(false);
    expect((await errorCards(q)).rows).toHaveLength(0);
  });

  it('com a configuração desligada, errar não cria card', async () => {
    const patch = await h.api('PATCH', '/settings', { autoCardOnWrong: false });
    expect(patch.statusCode, patch.body).toBe(200);
    expect(patch.json().autoCardOnWrong).toBe(false);
    try {
      const q = await mkQuestion();
      const res = await answer(q, 'wrong');
      expect(attemptResultSchema.parse(res.json()).errorCardCreated).toBe(false);
      expect((await errorCards(q)).rows).toHaveLength(0);
    } finally {
      await h.api('PATCH', '/settings', { autoCardOnWrong: true });
    }
  });

  it('dissertativa errada vira card com a resposta modelo', async () => {
    const q = await mkQuestion({ type: 'essay', options: undefined, answerMd: 'Explique elasticidade.' });
    const res = await h.api('POST', `/questions/${q.id}/attempts`, {
      attemptId: randomUUID(),
      version: q.version,
      selfAssessment: false,
      textAnswer: 'não sei',
      responseMs: 500,
    });
    expect(attemptResultSchema.parse(res.json()).errorCardCreated).toBe(true);
    const { rows } = await errorCards(q);
    expect(rows[0]!.backMd).toContain('Explique elasticidade.');
  });

  it('apagado o card, um novo erro recria', async () => {
    const q = await mkQuestion();
    await answer(q, 'wrong');
    const [card] = (await errorCards(q)).rows;
    expect((await h.api('DELETE', `/cards/${card!.id}`)).statusCode).toBe(204);
    const res = await answer(q, 'wrong');
    expect(attemptResultSchema.parse(res.json()).errorCardCreated).toBe(true);
  });

  it('o card entra na fila de revisão como novo', async () => {
    const q = await mkQuestion();
    await answer(q, 'wrong');
    const { page } = await errorCards(q);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((c) => c.tags.includes('erro'))).toBe(true);
  });
});
