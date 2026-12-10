import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let b: TestUser;

type Action = { id: string; tone: string; title: string; href: string };
const get = async (u: { api: Harness['api'] }) => (await u.api('GET', '/stats/diagnosis')).json() as { from: string; to: string; actions: Action[] };

beforeAll(async () => {
  h = await setupHarness();
  b = await addUser(h);
});
afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('diagnóstico semanal', () => {
  it('exige login', async () => {
    expect((await h.anon('GET', '/stats/diagnosis')).statusCode).toBe(401);
  });

  it('conta nova: pede para responder questões e avisa da falta de estudo', async () => {
    const d = await get(b);
    expect(d.actions.map((a) => a.id)).toEqual(expect.arrayContaining(['no-data', 'consistency']));
    expect(d.from < d.to).toBe(true);
  });

  it('muitos erros num tema viram um alerta com o link das questões erradas, só para a própria conta', async () => {
    const track = (await b.api('POST', '/tracks', { name: uniq('diag') })).json() as { id: string };
    const topic = (await b.api('POST', '/topics', { trackId: track.id, name: 'Redes' })).json() as { id: string };
    const q = (await b.api('POST', '/questions', { type: 'true_false', statementMd: uniq('V ou F'), correctAnswer: true, topicId: topic.id })).json() as { id: string; options: { id: string; textMd: string }[] };
    const right = q.options.find((o) => /verdadeiro/i.test(o.textMd))!.id;
    const wrong = q.options.find((o) => o.id !== right)!.id;
    for (let i = 0; i < 8; i++) {
      const res = await b.api('POST', `/questions/${q.id}/attempts`, { attemptId: randomUUID(), version: 1, selectedOptionIds: [i < 2 ? right : wrong], responseMs: 500 });
      expect(res.statusCode, res.body).toBe(201);
    }
    const weak = (await get(b)).actions.find((a) => a.id === `weak:${topic.id}`);
    expect(weak).toMatchObject({ tone: 'warn', title: 'Reforce “Redes”', href: `/questions?topicId=${topic.id}&situacao=missed` });
    expect((await get(h)).actions.some((a) => a.id.startsWith('weak:'))).toBe(false);
  });
});
