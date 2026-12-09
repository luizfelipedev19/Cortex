import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  generatePlanResponseSchema,
  planItemSchema,
  planResponseSchema,
  topicSchema,
  trackSchema,
} from '@cortex/shared';
import { setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
const trackIds: string[] = [];

const dayOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function mkTrack(examInDays: number | null) {
  const res = await h.api('POST', '/tracks', { name: uniq('plan') });
  const t = trackSchema.parse(res.json());
  trackIds.push(t.id);
  if (examInDays !== null) {
    const up = await h.api('PATCH', `/tracks/${t.id}`, { examDate: dayOffset(examInDays) });
    expect(up.statusCode).toBe(200);
  }
  const dom = await h.api('POST', `/tracks/${t.id}/domains`, { name: 'Dom', weightPercent: 100 });
  const domainId = dom.json().id as string;
  const topics = [];
  for (const name of ['Redes', 'Banco']) {
    const r = await h.api('POST', '/topics', { trackId: t.id, domainId, name });
    topics.push(topicSchema.parse(r.json()));
  }
  return { id: t.id, topics };
}

async function addQuestions(topicId: string, n: number) {
  for (let i = 0; i < n; i++) {
    const res = await h.api('POST', '/questions', {
      type: 'true_false',
      statementMd: uniq(`pergunta ${i}`),
      correctAnswer: true,
      topicId,
    });
    expect(res.statusCode).toBe(201);
  }
}

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  for (const id of trackIds) await h.api('DELETE', `/tracks/${id}`);
  await h.close();
});

describe('cronograma', () => {
  it('exige autenticação', async () => {
    const res = await h.anon('GET', `/plan?from=${dayOffset(0)}&to=${dayOffset(5)}`);
    expect(res.statusCode).toBe(401);
  });

  it('sem data de prova: 400 no_exam_date', async () => {
    const t = await mkTrack(null);
    const res = await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('no_exam_date');
  });

  it('trilha inexistente: 404; minutos inválidos: 400', async () => {
    const res = await h.api('POST', '/tracks/00000000-0000-4000-8000-000000000000/plan/generate', {
      dailyMinutes: 60,
    });
    expect(res.statusCode).toBe(404);
    const t = await mkTrack(20);
    expect((await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 5 })).statusCode).toBe(400);
  });

  it('gera o plano até a véspera da prova, com os dois temas e simulados', async () => {
    const t = await mkTrack(21);
    await addQuestions(t.topics[0]!.id, 10);
    const res = await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
    expect(res.statusCode).toBe(200);
    const out = generatePlanResponseSchema.parse(res.json());
    expect(out.items.length).toBeGreaterThan(10);
    expect(out.items.every((i) => i.date < dayOffset(21))).toBe(true);
    const ids = new Set(out.items.map((i) => i.topicId));
    for (const topic of t.topics) expect(ids.has(topic.id)).toBe(true);
    expect(out.items.some((i) => i.kind === 'mock')).toBe(true);
  });

  it('sem questões na trilha: não marca simulados e avisa needsQuestions', async () => {
    const t = await mkTrack(21);
    const out = generatePlanResponseSchema.parse(
      (await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 })).json(),
    );
    expect(out.needsQuestions).toBe(true);
    expect(out.items.some((i) => i.kind === 'mock')).toBe(false);
    expect(out.items.length).toBeGreaterThan(10);
  });

  it('regerar preserva o que já foi concluído e não duplica', async () => {
    const t = await mkTrack(15);
    const first = generatePlanResponseSchema.parse(
      (await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 })).json(),
    );
    const target = first.items[0]!;
    const done = await h.api('PATCH', `/plan/${target.id}`, { done: true });
    expect(planItemSchema.parse(done.json()).doneAt).not.toBeNull();

    const second = generatePlanResponseSchema.parse(
      (await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 })).json(),
    );
    expect(second.items.find((i) => i.id === target.id)?.doneAt).not.toBeNull();
    expect(second.items).toHaveLength(first.items.length);
    const keys = second.items.map((i) => `${i.date}|${i.kind}|${i.topicId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('PATCH desfaz a conclusão; id inexistente é 404', async () => {
    const t = await mkTrack(10);
    const gen = generatePlanResponseSchema.parse(
      (await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 45 })).json(),
    );
    const id = gen.items[0]!.id;
    await h.api('PATCH', `/plan/${id}`, { done: true });
    const undone = await h.api('PATCH', `/plan/${id}`, { done: false });
    expect(planItemSchema.parse(undone.json()).doneAt).toBeNull();
    const miss = await h.api('PATCH', '/plan/00000000-0000-4000-8000-000000000000', { done: true });
    expect(miss.statusCode).toBe(404);
  });

  it('GET /plan filtra por período e por trilha', async () => {
    const t = await mkTrack(12);
    await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
    const res = await h.api('GET', `/plan?trackId=${t.id}&from=${dayOffset(0)}&to=${dayOffset(2)}`);
    const items = planResponseSchema.parse(res.json()).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.trackId === t.id && i.date <= dayOffset(2))).toBe(true);
  });

  it('DELETE /tracks/:id/plan remove os pendentes; excluir a trilha com plano funciona', async () => {
    const t = await mkTrack(12);
    await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
    expect((await h.api('DELETE', `/tracks/${t.id}/plan`)).statusCode).toBe(204);
    const res = await h.api('GET', `/plan?trackId=${t.id}&from=${dayOffset(-1)}&to=${dayOffset(30)}`);
    expect(planResponseSchema.parse(res.json()).items).toHaveLength(0);

    await h.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 });
    expect((await h.api('DELETE', `/tracks/${t.id}`)).statusCode).toBe(204);
  });
});
