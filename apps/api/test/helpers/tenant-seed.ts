import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { TestUser } from './session.js';

/**
 * Dados "ricos" de uma conta para os testes de vazamento entre contas (tenant-leak-*).
 * Tudo carrega `mark` (marcador único), e todos os ids criados ficam em `ids` para varredura.
 */
export interface Seed {
  mark: string;
  tagName: string;
  trackId: string;
  domainId: string;
  topicId: string;
  childTopicId: string;
  topicName: string;
  childTopicName: string;
  folderId: string;
  childFolderId: string;
  noteId: string;
  cardId: string;
  clozeCardId: string;
  cardItemIds: string[];
  questionIds: string[];
  tfQuestionId: string;
  essayQuestionId: string;
  questionStatement: string;
  /** Opções da 1ª questão single: [correta, ...erradas]. */
  optionIds: string[];
  correctOptionId: string;
  questionVersion: number;
  attemptId: string;
  finishedExamId: string;
  activeExamId: string;
  studySessionId: string;
  planItemIds: string[];
  tagIds: string[];
  /** Todos os ids acima (minúsculos) + e-mail e id da conta. */
  ids: Set<string>;
}

export function ok(res: LightMyRequestResponse, codes: number[] = [200, 201]): unknown {
  expect(codes, `${res.statusCode} ${res.body.slice(0, 400)}`).toContain(res.statusCode);
  return res.json();
}

export const dayOffset = (days: number): string =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function seedRich(u: TestUser): Promise<Seed> {
  const mark = `zq${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const tagName = `tag-${mark}`;
  const ids = new Set<string>([u.id.toLowerCase(), u.email.toLowerCase()]);
  const add = <T extends string>(id: T): T => {
    ids.add(id.toLowerCase());
    return id;
  };

  const track = ok(await u.api('POST', '/tracks', { name: `Trilha ${mark}`, description: `desc ${mark}` })) as Json;
  const trackId = add(track.id as string);
  ok(
    await u.api('PATCH', `/tracks/${trackId}`, { examDate: dayOffset(30), targetScore: 800, passScore: 700 }),
  );
  const domain = ok(await u.api('POST', `/tracks/${trackId}/domains`, { name: `Dominio ${mark}`, weightPercent: 100 })) as Json;
  const domainId = add(domain.id as string);
  const topicName = `Tema ${mark}`;
  const childTopicName = `Subtema ${mark}`;
  const topic = ok(await u.api('POST', '/topics', { trackId, domainId, name: topicName })) as Json;
  const topicId = add(topic.id as string);
  const child = ok(await u.api('POST', '/topics', { trackId, parentId: topicId, name: childTopicName })) as Json;
  const childTopicId = add(child.id as string);

  const folder = ok(await u.api('POST', '/folders', { name: `Pasta ${mark}`, color: '#112233' })) as Json;
  const folderId = add(folder.id as string);
  const childFolder = ok(await u.api('POST', '/folders', { name: `Sub ${mark}`, parentId: folderId })) as Json;
  const childFolderId = add(childFolder.id as string);

  const note = ok(
    await u.api('POST', '/notes', {
      title: `Nota ${mark}`,
      bodyMd: `corpo secreto ${mark}`,
      topicIds: [topicId],
      tags: ['alfa', tagName],
      folderId,
    }),
  ) as Json;
  const noteId = add(note.id as string);

  const card = ok(
    await u.api('POST', '/cards', {
      type: 'reversible',
      frontMd: `frente ${mark}`,
      backMd: `verso ${mark}`,
      noteId,
      topicId,
      tags: ['alfa', tagName],
    }),
  ) as Json;
  const cardId = add(card.id as string);
  const cloze = ok(
    await u.api('POST', '/cards', { type: 'cloze', frontMd: `{{c1::${mark}}} lacuna`, topicId, tags: [tagName] }),
  ) as Json;
  const clozeCardId = add(cloze.id as string);
  const cardItemIds = [...(card.items as Json[]), ...(cloze.items as Json[])].map((i) => add(i.id as string));

  const questionStatement = `Enunciado ${mark} principal`;
  const questions: Json[] = [];
  for (let i = 0; i < 4; i++) {
    questions.push(
      ok(
        await u.api('POST', '/questions', {
          type: 'single',
          statementMd: i === 0 ? questionStatement : `Enunciado ${mark} ${i}`,
          explanationMd: `explica ${mark}`,
          options: [
            { textMd: `certa ${mark}`, isCorrect: true },
            { textMd: `errada ${mark}`, isCorrect: false },
            { textMd: `outra ${mark}`, isCorrect: false },
          ],
          topicId: i % 2 === 0 ? topicId : childTopicId,
          noteId,
          source: `fonte ${mark}`,
          tags: ['alfa', tagName],
        }),
      ) as Json,
    );
  }
  const tf = ok(
    await u.api('POST', '/questions', {
      type: 'true_false',
      statementMd: `VF ${mark}`,
      correctAnswer: true,
      topicId,
      tags: [tagName],
    }),
  ) as Json;
  const essay = ok(
    await u.api('POST', '/questions', {
      type: 'essay',
      statementMd: `Dissertativa ${mark}`,
      answerMd: `resposta ${mark}`,
      topicId,
    }),
  ) as Json;
  const questionIds = questions.map((q) => add(q.id as string));
  const tfQuestionId = add(tf.id as string);
  const essayQuestionId = add(essay.id as string);
  for (const q of [...questions, tf]) for (const o of q.options as Json[]) add(o.id as string);
  const q0 = questions[0]!;
  const opts = q0.options as Json[];
  const correctOptionId = opts.find((o) => o.isCorrect)!.id as string;
  const optionIds = [correctOptionId, ...opts.filter((o) => !o.isCorrect).map((o) => o.id as string)];

  // Tentativa errada (gera card de erro com autoCardOnWrong padrão) + uma certa.
  const attemptId = add(randomUUID());
  ok(
    await u.api('POST', `/questions/${q0.id}/attempts`, {
      attemptId,
      version: q0.version,
      selectedOptionIds: [optionIds[1]],
      responseMs: 1000,
    }),
  );
  ok(
    await u.api('POST', `/questions/${questions[1]!.id}/attempts`, {
      attemptId: add(randomUUID()),
      version: questions[1]!.version,
      selectedOptionIds: [(questions[1]!.options as Json[]).find((o) => o.isCorrect)!.id],
      responseMs: 1000,
    }),
  );

  // Revisão de um item da fila.
  const queue = ok(await u.api('GET', '/review/queue')) as Json;
  const item = (queue.items as Json[])[0];
  if (item) ok(await u.api('POST', `/review/items/${item.itemId}/answer`, { rating: 4, responseMs: 1500 }));

  // Simulado finalizado (com cards gerados) e outro ativo.
  const finishedExamId = add(randomUUID());
  ok(
    await u.api('POST', '/exams', {
      examId: finishedExamId,
      trackId,
      mode: 'custom',
      questionCount: 3,
      timeLimitS: null,
    }),
    [201],
  );
  const s = ok(await u.api('GET', `/exams/${finishedExamId}`)) as Json;
  for (const it of s.items as Json[]) {
    const v = ok(await u.api('GET', `/exams/${finishedExamId}/questions/${it.position}`)) as Json;
    const sel = (v.options as Json[]).slice(0, v.selectCount ?? 1).map((o) => o.id as string);
    ok(await u.api('PUT', `/exams/${finishedExamId}/questions/${it.position}`, { selectedOptionIds: sel, flagged: false }));
  }
  ok(await u.api('POST', `/exams/${finishedExamId}/finish`));
  const cardsRes = ok(await u.api('POST', `/exams/${finishedExamId}/cards`, {})) as Json;
  for (const id of cardsRes.cardIds as string[]) add(id);

  const activeExamId = add(randomUUID());
  ok(
    await u.api('POST', '/exams', { examId: activeExamId, trackId, mode: 'custom', questionCount: 2, timeLimitS: 3600 }),
    [201],
  );

  const studySessionId = add(randomUUID());
  ok(
    await u.api('POST', '/study-sessions', {
      id: studySessionId,
      trackId,
      topicId,
      startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
      durationS: 1800,
      note: `sessao ${mark}`,
    }),
  );

  const plan = ok(await u.api('POST', `/tracks/${trackId}/plan/generate`, { dailyMinutes: 60 })) as Json;
  const planItemIds = (plan.items as Json[]).map((p) => add(p.id as string));
  expect(planItemIds.length).toBeGreaterThan(0);

  ok(
    await u.api('PATCH', '/settings', {
      timezone: 'Asia/Tokyo',
      dailyNewLimit: 7,
      dailyReviewLimit: 77,
      dailyStudyGoalMin: 333,
      reminderEnabled: true,
      reminderTime: '06:45',
      autoCardOnWrong: false,
    }),
  );
  ok(await u.api('POST', '/achievements/check'));

  const tags = ok(await u.api('GET', '/tags')) as Json;
  const tagIds = (tags.items as Json[]).map((t) => add(t.id as string));
  expect((tags.items as Json[]).map((t) => t.name)).toEqual(expect.arrayContaining(['alfa', tagName]));

  // Ids derivados (cards de erro, itens de cards criados pelo simulado).
  const allCards = ok(await u.api('GET', '/cards?pageSize=100')) as Json;
  for (const c of allCards.items as Json[]) {
    add(c.id as string);
    for (const i of c.items as Json[]) add(i.id as string);
  }

  return {
    mark,
    tagName,
    trackId,
    domainId,
    topicId,
    childTopicId,
    topicName,
    childTopicName,
    folderId,
    childFolderId,
    noteId,
    cardId,
    clozeCardId,
    cardItemIds,
    questionIds,
    tfQuestionId,
    essayQuestionId,
    questionStatement,
    optionIds,
    correctOptionId,
    questionVersion: q0.version as number,
    attemptId,
    finishedExamId,
    activeExamId,
    studySessionId,
    planItemIds,
    tagIds,
    ids,
  };
}

/** Estado observável dos recursos da conta (lido por ela mesma) para comparar antes/depois. */
export async function snapshot(u: TestUser, s: Seed): Promise<Record<string, unknown>> {
  const get = async (url: string): Promise<unknown> => {
    const r = await u.api('GET', url);
    return { status: r.statusCode, body: r.statusCode === 200 ? stripVolatile(r.json()) : null };
  };
  const out: Record<string, unknown> = {};
  const urls = [
    '/tracks',
    `/tracks/${s.trackId}/topics`,
    '/folders',
    `/notes/${s.noteId}`,
    `/cards/${s.cardId}`,
    `/cards/${s.clozeCardId}`,
    `/cards/${s.cardId}/reviews`,
    ...s.questionIds.map((id) => `/questions/${id}`),
    `/questions/${s.tfQuestionId}`,
    `/questions/${s.questionIds[0]}/attempts`,
    `/exams/${s.finishedExamId}`,
    `/exams/${s.finishedExamId}/result`,
    `/exams/${s.activeExamId}`,
    `/exams/${s.activeExamId}/questions/0`,
    '/exams?pageSize=100',
    '/study-sessions?pageSize=100',
    `/plan?trackId=${s.trackId}&from=${dayOffset(-2)}&to=${dayOffset(60)}`,
    '/tags',
    '/settings',
    '/notes?pageSize=100',
    '/cards?pageSize=100',
    '/questions?pageSize=100',
  ];
  for (const url of urls) out[url] = await get(url);
  return out;
}

function stripVolatile(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripVolatile);
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (k === 'clock' || k === 'serverNow') continue;
      o[k] = stripVolatile(val);
    }
    return o;
  }
  return v;
}

/** Retorna os "needles" (ids/marcadores de A) encontrados no corpo. */
export function findLeaks(body: string, needles: Iterable<string>): string[] {
  const low = body.toLowerCase();
  return [...needles].filter((n) => low.includes(n.toLowerCase()));
}
