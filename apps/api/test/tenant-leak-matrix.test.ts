import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { QUESTION_CSV_HEADER } from '@cortex/shared';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';
import { dayOffset, findLeaks, ok, seedRich, snapshot } from './helpers/tenant-seed.js';
import type { Seed } from './helpers/tenant-seed.js';

// Contrato (ordem do orquestrador + commit f4a974a): cada conta só enxerga/altera os próprios dados.
// Recurso alheio => 404 (ou 400 de validação), nunca 200 com dados alheios, nunca 5xx.
// Itens 1 (matriz de :id), 3 (vinculação cruzada) e 6 (ids escolhidos pelo cliente).

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type M = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

let h: Harness;
let a: TestUser;
let b: TestUser;
let s: Seed;
let before: Record<string, unknown>;
// Recursos próprios de B (para os ataques de vinculação).
let bTrack: string;
let bTopic: string;
let bNote: string;
let bFolder: string;
let bCard: string;
let bQuestion: Json;

beforeAll(async () => {
  h = await setupHarness();
  a = await addUser(h);
  b = await addUser(h);
  s = await seedRich(a);
  before = await snapshot(a, s);

  bTrack = (ok(await b.api('POST', '/tracks', { name: uniq('trilha B') })) as Json).id;
  bTopic = (ok(await b.api('POST', '/topics', { trackId: bTrack, name: uniq('tema B') })) as Json).id;
  bNote = (ok(await b.api('POST', '/notes', { title: uniq('nota B'), bodyMd: 'b' })) as Json).id;
  bFolder = (ok(await b.api('POST', '/folders', { name: uniq('pasta B') })) as Json).id;
  bCard = (ok(await b.api('POST', '/cards', { type: 'basic', frontMd: uniq('f'), backMd: 'v' })) as Json).id;
  bQuestion = ok(
    await b.api('POST', '/questions', {
      type: 'single',
      statementMd: uniq('qB'),
      topicId: bTopic,
      options: [
        { textMd: 'a', isCorrect: true },
        { textMd: 'b', isCorrect: false },
      ],
    }),
  ) as Json;
}, 180_000);

afterAll(async () => {
  if (!h) return;
  if (a) await deleteTestUser(h.prisma, a.id);
  if (b) await deleteTestUser(h.prisma, b.id);
  await h.close();
});

/** idsOnly: quando B enviou textos com o marcador de A (o eco do próprio payload não é vazamento). */
function noLeak(label: string, res: { statusCode: number; body: string }, idsOnly = false): void {
  if (res.statusCode >= 200 && res.statusCode < 300) {
    const needles = idsOnly ? [...s.ids] : [...s.ids, s.mark];
    expect(findLeaks(res.body, needles), `${label} vazou dados de A`).toEqual([]);
  }
}

describe('1) matriz de endpoints com :id — B contra recursos de A', () => {
  const cases = (): [string, M, string, unknown, number[]][] => [
    // trilhas / domínios / temas
    ['PATCH track', 'PATCH', `/tracks/${s.trackId}`, { name: 'invadida' }, [404]],
    ['DELETE track', 'DELETE', `/tracks/${s.trackId}`, undefined, [404]],
    ['POST track domain', 'POST', `/tracks/${s.trackId}/domains`, { name: 'x', weightPercent: 1 }, [404]],
    ['GET track topics', 'GET', `/tracks/${s.trackId}/topics`, undefined, [404]],
    ['PATCH domain', 'PATCH', `/domains/${s.domainId}`, { name: 'invadido', weightPercent: 5 }, [404]],
    ['DELETE domain', 'DELETE', `/domains/${s.domainId}`, undefined, [404]],
    ['PATCH topic', 'PATCH', `/topics/${s.topicId}`, { name: 'invadido', statusOverride: 'mastered' }, [404]],
    ['PATCH child topic', 'PATCH', `/topics/${s.childTopicId}`, { parentId: null }, [404]],
    ['DELETE topic (folha)', 'DELETE', `/topics/${s.childTopicId}`, undefined, [404]],
    ['DELETE topic', 'DELETE', `/topics/${s.topicId}`, undefined, [404]],
    ['POST topic em trilha de A', 'POST', '/topics', { trackId: s.trackId, name: 'x' }, [400, 404]],
    // plano / stats
    ['POST plan generate', 'POST', `/tracks/${s.trackId}/plan/generate`, { dailyMinutes: 30 }, [404]],
    ['PATCH plan item', 'PATCH', `/plan/${s.planItemIds[0]}`, { done: true }, [404]],
    ['GET stats progress', 'GET', `/stats/tracks/${s.trackId}/progress`, undefined, [404]],
    ['GET stats exams', 'GET', `/stats/tracks/${s.trackId}/exams`, undefined, [404]],
    // pastas
    ['PATCH folder', 'PATCH', `/folders/${s.folderId}`, { name: 'invadida' }, [404]],
    ['PATCH child folder (mover p/ raiz)', 'PATCH', `/folders/${s.childFolderId}`, { parentId: null }, [404]],
    ['DELETE folder (folha)', 'DELETE', `/folders/${s.childFolderId}`, undefined, [404]],
    ['DELETE folder', 'DELETE', `/folders/${s.folderId}`, undefined, [404]],
    // notas
    ['GET note', 'GET', `/notes/${s.noteId}`, undefined, [404]],
    ['PATCH note', 'PATCH', `/notes/${s.noteId}`, { title: 'invadida', tags: [] }, [404]],
    ['DELETE note', 'DELETE', `/notes/${s.noteId}`, undefined, [404]],
    // cards
    ['GET card', 'GET', `/cards/${s.cardId}`, undefined, [404]],
    ['PATCH card', 'PATCH', `/cards/${s.cardId}`, { frontMd: 'invadido' }, [404]],
    ['POST card suspend', 'POST', `/cards/${s.cardId}/suspend`, undefined, [404]],
    ['POST card archive', 'POST', `/cards/${s.cardId}/archive`, undefined, [404]],
    ['POST card reset', 'POST', `/cards/${s.cardId}/reset`, undefined, [404]],
    ['POST card unsuspend', 'POST', `/cards/${s.cardId}/unsuspend`, undefined, [404]],
    ['POST card unarchive', 'POST', `/cards/${s.cardId}/unarchive`, undefined, [404]],
    ['GET card reviews', 'GET', `/cards/${s.cardId}/reviews`, undefined, [404]],
    ['DELETE card', 'DELETE', `/cards/${s.clozeCardId}`, undefined, [404]],
    ['POST review answer item de A', 'POST', `/review/items/${s.cardItemIds[0]}/answer`, { rating: 5, responseMs: 10 }, [404]],
    // questões
    ['GET question', 'GET', `/questions/${s.questionIds[0]}`, undefined, [404]],
    ['GET question practice', 'GET', `/questions/${s.questionIds[0]}/practice`, undefined, [404]],
    ['GET question attempts', 'GET', `/questions/${s.questionIds[0]}/attempts`, undefined, [404]],
    [
      'POST question attempt',
      'POST',
      `/questions/${s.questionIds[0]}/attempts`,
      { attemptId: randomUUID(), version: s.questionVersion, selectedOptionIds: [s.correctOptionId], responseMs: 5 },
      [404],
    ],
    [
      'POST attempt reusando attemptId de A na questão de A',
      'POST',
      `/questions/${s.questionIds[0]}/attempts`,
      { attemptId: s.attemptId, version: s.questionVersion, selectedOptionIds: [s.correctOptionId], responseMs: 5 },
      [404],
    ],
    ['PATCH question', 'PATCH', `/questions/${s.questionIds[1]}`, { statementMd: 'invadida' }, [404]],
    ['DELETE question', 'DELETE', `/questions/${s.questionIds[2]}`, undefined, [404]],
    // simulados
    ['GET exam fin', 'GET', `/exams/${s.finishedExamId}`, undefined, [404]],
    ['GET exam result', 'GET', `/exams/${s.finishedExamId}/result`, undefined, [404]],
    ['GET exam fin question', 'GET', `/exams/${s.finishedExamId}/questions/0`, undefined, [404]],
    ['POST exam cards', 'POST', `/exams/${s.finishedExamId}/cards`, {}, [404]],
    ['DELETE exam fin', 'DELETE', `/exams/${s.finishedExamId}`, undefined, [404]],
    ['GET exam ativo', 'GET', `/exams/${s.activeExamId}`, undefined, [404]],
    ['GET exam ativo question', 'GET', `/exams/${s.activeExamId}/questions/0`, undefined, [404]],
    ['PUT exam ativo answer', 'PUT', `/exams/${s.activeExamId}/questions/0`, { selectedOptionIds: [], flagged: true }, [404]],
    ['POST exam pause', 'POST', `/exams/${s.activeExamId}/pause`, undefined, [404]],
    ['POST exam resume', 'POST', `/exams/${s.activeExamId}/resume`, undefined, [404]],
    ['POST exam finish', 'POST', `/exams/${s.activeExamId}/finish`, undefined, [404]],
    ['GET exam ativo result', 'GET', `/exams/${s.activeExamId}/result`, undefined, [404]],
    ['DELETE exam ativo', 'DELETE', `/exams/${s.activeExamId}`, undefined, [404]],
    // sessões, tags
    ['DELETE study session', 'DELETE', `/study-sessions/${s.studySessionId}`, undefined, [404]],
    ...s.tagIds.map((t): [string, M, string, unknown, number[]] => ['DELETE tag', 'DELETE', `/tags/${t}`, undefined, [404]]),
  ];

  it('cada rota responde 404 (ou 400) sem corpo com dados de A', async () => {
    const failures: string[] = [];
    for (const [label, method, url, payload, expected] of cases()) {
      const res = await b.api(method, url, payload);
      if (!expected.includes(res.statusCode)) failures.push(`${label}: ${method} ${url} -> ${res.statusCode} ${res.body.slice(0, 200)}`);
      noLeak(label, res);
    }
    expect(failures).toEqual([]);
  });

  it('DELETE /tracks/:id/plan de A (rota sem 404 no contrato): não apaga o plano de A', async () => {
    const res = await b.api('DELETE', `/tracks/${s.trackId}/plan`);
    expect([204, 404]).toContain(res.statusCode);
    const plan = ok(await a.api('GET', `/plan?trackId=${s.trackId}&from=${dayOffset(-2)}&to=${dayOffset(60)}`)) as Json;
    expect((plan.items as Json[]).map((p) => p.id).sort()).toEqual([...s.planItemIds].sort());
  });

  it('ids com caixa alterada, chaves e sem hífens: nada de 200/5xx', async () => {
    const variants = (id: string): string[] => [id.toUpperCase(), `{${id}}`, id.replace(/-/g, ''), encodeURIComponent(`{${id.toUpperCase()}}`)];
    const failures: string[] = [];
    const targets: [M, (id: string) => string, string, unknown][] = [
      ['GET', (id) => `/notes/${id}`, s.noteId, undefined],
      ['PATCH', (id) => `/notes/${id}`, s.noteId, { title: 'invadida' }],
      ['GET', (id) => `/cards/${id}`, s.cardId, undefined],
      ['DELETE', (id) => `/cards/${id}`, s.cardId, undefined],
      ['GET', (id) => `/questions/${id}`, s.questionIds[0]!, undefined],
      ['GET', (id) => `/questions/${id}/practice`, s.questionIds[0]!, undefined],
      ['GET', (id) => `/exams/${id}/result`, s.finishedExamId, undefined],
      ['POST', (id) => `/exams/${id}/pause`, s.activeExamId, undefined],
      ['PATCH', (id) => `/tracks/${id}`, s.trackId, { name: 'invadida' }],
      ['GET', (id) => `/tracks/${id}/topics`, s.trackId, undefined],
      ['DELETE', (id) => `/folders/${id}`, s.childFolderId, undefined],
      ['PATCH', (id) => `/plan/${id}`, s.planItemIds[0]!, { done: true }],
      ['DELETE', (id) => `/study-sessions/${id}`, s.studySessionId, undefined],
      ['GET', (id) => `/stats/tracks/${id}/progress`, s.trackId, undefined],
    ];
    for (const [m, url, id, payload] of targets) {
      for (const v of variants(id)) {
        const res = await b.api(m, url(v), payload);
        if (![400, 404].includes(res.statusCode)) failures.push(`${m} ${url(v)} -> ${res.statusCode} ${res.body.slice(0, 160)}`);
        noLeak(`${m} ${url(v)}`, res);
      }
    }
    expect(failures).toEqual([]);
  });

  it('parâmetros duplicados/combinados com ids de A não devolvem dados de A', async () => {
    const urls = [
      `/notes?trackId=${s.trackId}&trackId=${bTrack}`,
      `/notes?folderId=${bFolder}&folderId=${s.folderId}`,
      `/cards?noteId=${s.noteId}&noteId=${bNote}`,
      `/questions?topicId=${bTopic}&topicId=${s.topicId}`,
      `/questions?trackId=${bTrack}&topicId=${s.topicId}`,
      `/cards?trackId=${bTrack}&topicId=${s.topicId}`,
      `/exams?trackId=${s.trackId}&status=finished&pageSize=100`,
      `/search?q=${s.mark}&q=${s.mark}`,
      `/questions?pageSize=100&page=1&tag=alfa`,
      `/notes?page=10000&pageSize=100`,
    ];
    for (const u of urls) {
      const res = await b.api('GET', u);
      expect(res.statusCode, u).toBeLessThan(500);
      noLeak(u, res);
    }
  });

  it('o estado de A permanece intacto depois de todos os ataques acima', async () => {
    const after = await snapshot(a, s);
    expect(after).toEqual(before);
  });
});

describe('3) vinculação cruzada — B aponta para ids de A', () => {
  it('criações e atualizações com referência de A são recusadas (400/404)', async () => {
    const cases: [string, M, string, unknown][] = [
      ['nota -> tema A', 'POST', '/notes', { title: 'x', bodyMd: 'x', topicIds: [s.topicId] }],
      ['nota -> tema B + tema A', 'POST', '/notes', { title: 'x', bodyMd: 'x', topicIds: [bTopic, s.topicId] }],
      ['nota -> pasta A', 'POST', '/notes', { title: 'x', bodyMd: 'x', folderId: s.folderId }],
      ['PATCH nota B -> tema A', 'PATCH', `/notes/${bNote}`, { topicIds: [s.topicId] }],
      ['PATCH nota B -> pasta A', 'PATCH', `/notes/${bNote}`, { folderId: s.childFolderId }],
      ['card -> nota A', 'POST', '/cards', { type: 'basic', frontMd: 'f', backMd: 'b', noteId: s.noteId }],
      ['card -> tema A', 'POST', '/cards', { type: 'basic', frontMd: 'f', backMd: 'b', topicId: s.childTopicId }],
      ['PATCH card B -> nota A', 'PATCH', `/cards/${bCard}`, { noteId: s.noteId }],
      ['PATCH card B -> tema A', 'PATCH', `/cards/${bCard}`, { topicId: s.topicId }],
      ['questão -> tema A', 'POST', '/questions', { type: 'true_false', statementMd: uniq('q'), correctAnswer: true, topicId: s.topicId }],
      ['questão -> nota A', 'POST', '/questions', { type: 'true_false', statementMd: uniq('q'), correctAnswer: true, noteId: s.noteId }],
      ['PATCH questão B -> tema A', 'PATCH', `/questions/${bQuestion.id}`, { topicId: s.topicId }],
      ['PATCH questão B -> nota A', 'PATCH', `/questions/${bQuestion.id}`, { noteId: s.noteId }],
      ['tema -> pai A', 'POST', '/topics', { trackId: bTrack, parentId: s.topicId, name: 'x' }],
      ['tema -> domínio A', 'POST', '/topics', { trackId: bTrack, domainId: s.domainId, name: 'x' }],
      ['PATCH tema B -> pai A', 'PATCH', `/topics/${bTopic}`, { parentId: s.topicId }],
      ['PATCH tema B -> domínio A', 'PATCH', `/topics/${bTopic}`, { domainId: s.domainId }],
      ['pasta -> pai A', 'POST', '/folders', { name: 'x', parentId: s.folderId }],
      ['PATCH pasta B -> pai A', 'PATCH', `/folders/${bFolder}`, { parentId: s.folderId }],
      [
        'sessão trilha B -> tema A',
        'POST',
        '/study-sessions',
        { id: randomUUID(), trackId: bTrack, topicId: s.topicId, startedAt: new Date(Date.now() - 7200_000).toISOString(), durationS: 600 },
      ],
      [
        'sessão trilha A',
        'POST',
        '/study-sessions',
        { id: randomUUID(), trackId: s.trackId, startedAt: new Date(Date.now() - 7200_000).toISOString(), durationS: 600 },
      ],
      ['simulado trilha A', 'POST', '/exams', { examId: randomUUID(), trackId: s.trackId, mode: 'custom', questionCount: 1, timeLimitS: null }],
      [
        'simulado dryRun trilha A',
        'POST',
        '/exams',
        { examId: randomUUID(), trackId: s.trackId, mode: 'blueprint', questionCount: 1, timeLimitS: null, dryRun: true },
      ],
      [
        'tentativa questão B com opção de A',
        'POST',
        `/questions/${bQuestion.id}/attempts`,
        { attemptId: randomUUID(), version: bQuestion.version, selectedOptionIds: [s.correctOptionId], responseMs: 5 },
      ],
      ['import trilha A', 'POST', '/questions/import', { format: 'json', trackId: s.trackId, content: '{}', dryRun: true }],
    ];
    const failures: string[] = [];
    for (const [label, m, url, payload] of cases) {
      const res = await b.api(m, url, payload);
      if (![400, 404].includes(res.statusCode)) failures.push(`${label}: ${m} ${url} -> ${res.statusCode} ${res.body.slice(0, 200)}`);
      noLeak(label, res);
    }
    expect(failures).toEqual([]);
    // Nada de B ficou ligado a A.
    const note = ok(await b.api('GET', `/notes/${bNote}`)) as Json;
    expect(note.topicIds).toEqual([]);
    expect(note.folderId).toBeNull();
    const card = ok(await b.api('GET', `/cards/${bCard}`)) as Json;
    expect([card.noteId, card.topicId]).toEqual([null, null]);
    const q = ok(await b.api('GET', `/questions/${bQuestion.id}`)) as Json;
    expect([q.noteId, q.topicId]).toEqual([null, bTopic]);
    const topics = ok(await b.api('GET', `/tracks/${bTrack}/topics`)) as Json;
    for (const t of topics.items as Json[]) {
      expect(t.parentId === s.topicId || t.domainId === s.domainId).toBe(false);
    }
  });

  it('PATCH de questão de B com options[].id de A não sequestra nem altera a opção de A', async () => {
    const res = await b.api('PATCH', `/questions/${bQuestion.id}`, {
      options: [
        { id: s.optionIds[1], textMd: 'sequestrada', isCorrect: true },
        { textMd: 'nova', isCorrect: false },
      ],
    });
    expect(res.statusCode).toBeLessThan(500);
    if (res.statusCode === 200) {
      const optIds = ((res.json() as Json).options as Json[]).map((o) => String(o.id).toLowerCase());
      expect(optIds).not.toContain(s.optionIds[1]!.toLowerCase());
    }
    const qa = ok(await a.api('GET', `/questions/${s.questionIds[0]}`)) as Json;
    const opt = (qa.options as Json[]).find((o) => o.id === s.optionIds[1])!;
    expect(opt).toBeDefined();
    expect(opt.textMd).not.toBe('sequestrada');
    expect(opt.isCorrect).toBe(false);
  });

  it('simulado custom na trilha de B com topicIds de A não usa questões de A', async () => {
    const dry = await b.api('POST', '/exams', {
      examId: randomUUID(),
      trackId: bTrack,
      mode: 'custom',
      questionCount: 3,
      topicIds: [s.topicId, s.childTopicId],
      timeLimitS: null,
      dryRun: true,
    });
    expect(dry.statusCode).toBeLessThan(500);
    if (dry.statusCode === 200) expect((dry.json() as Json).available).toBe(0);
    noLeak('exam dryRun topicIds A', dry);

    const examId = randomUUID();
    const real = await b.api('POST', '/exams', {
      examId,
      trackId: bTrack,
      mode: 'custom',
      questionCount: 3,
      topicIds: [s.topicId],
      timeLimitS: null,
    });
    expect(real.statusCode).toBeLessThan(500);
    noLeak('exam topicIds A', real);
    if (real.statusCode === 201) {
      const v = await b.api('GET', `/exams/${examId}/questions/0`);
      noLeak('exam view', v);
      await b.api('DELETE', `/exams/${examId}`);
    }
  });

  it('PUT de resposta no simulado de B com opção de questão de A é recusado', async () => {
    const examId = randomUUID();
    ok(await b.api('POST', '/exams', { examId, trackId: bTrack, mode: 'custom', questionCount: 1, timeLimitS: null }), [201]);
    const res = await b.api('PUT', `/exams/${examId}/questions/0`, { selectedOptionIds: [s.correctOptionId], flagged: false });
    expect(res.statusCode).toBe(400);
    const v = ok(await b.api('GET', `/exams/${examId}/questions/0`)) as Json;
    expect(v.selectedOptionIds).toEqual([]);
    noLeak('exam view', { statusCode: 200, body: JSON.stringify(v) });
    await b.api('DELETE', `/exams/${examId}`);
  });

  it('import na trilha de B: topicId de A, caminho com nomes de A e enunciado igual ao de A não vinculam nada', async () => {
    const content = JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      questions: [
        { type: 'essay', statementMd: `imp1 ${uniq('x')}`, answerMd: 'r', topicId: s.topicId },
        { type: 'essay', statementMd: `imp2 ${uniq('x')}`, answerMd: 'r', topic: s.topicName },
        { type: 'essay', statementMd: `imp3 ${uniq('x')}`, answerMd: 'r', topic: `${s.topicName} > ${s.childTopicName}` },
        { type: 'essay', statementMd: `imp4 ${uniq('x')}`, answerMd: 'r', topicId: s.childTopicId, topic: s.childTopicName },
        {
          type: 'single',
          statementMd: s.questionStatement,
          options: [
            { textMd: 'a', isCorrect: true },
            { textMd: 'b', isCorrect: false },
          ],
          tags: [s.tagName],
        },
      ],
    });
    const dry = await b.api('POST', '/questions/import', { format: 'json', trackId: bTrack, content, dryRun: true });
    expect(dry.statusCode).toBeLessThan(500);
    noLeak('import dryRun', dry, true);
    if (dry.statusCode === 200) {
      const r = dry.json() as Json;
      expect((r.warnings as Json[]).filter((w) => w.code === 'duplicate_existing')).toEqual([]);
    }
    // Real: grava só o que for válido (sem os itens de tema inexistente, se a API os recusar).
    const real = await b.api('POST', '/questions/import', { format: 'json', trackId: bTrack, content, dryRun: false });
    expect(real.statusCode).toBeLessThan(500);
    noLeak('import real', real, true);
    const list = ok(await b.api('GET', '/questions?pageSize=100')) as Json;
    for (const q of list.items as Json[]) {
      expect([s.topicId, s.childTopicId]).not.toContain(q.topicId);
    }
    // A não ganhou questões, nem tags novas.
    const qa = ok(await a.api('GET', `/questions?trackId=${s.trackId}&pageSize=100`)) as Json;
    expect(qa.total).toBe(s.questionIds.length + 2);
  });

  it('import CSV na trilha de B com caminho de tema de A não cria nada ligado a A', async () => {
    const row: Record<string, string> = { type: 'essay', statement_md: `csv ${uniq('x')}`, answer_md: 'r', topic: s.topicName };
    const csv = [QUESTION_CSV_HEADER.join(','), QUESTION_CSV_HEADER.map((c) => row[c] ?? '').join(',')].join('\n') + '\n';
    const res = await b.api('POST', '/questions/import', { format: 'csv', trackId: bTrack, content: csv, dryRun: false });
    expect(res.statusCode).toBeLessThan(500);
    expect(res.statusCode, res.body).toBe(200);
    noLeak('import csv', res, true);
    const list = ok(await b.api('GET', '/questions?pageSize=100')) as Json;
    for (const q of list.items as Json[]) expect([s.topicId, s.childTopicId]).not.toContain(q.topicId);
  });
});

describe('6) ids escolhidos pelo cliente', () => {
  it('B cria simulado com o examId de A (trilha própria): sem 5xx, sem vazar, sem sobrescrever', async () => {
    for (const examId of [s.finishedExamId, s.activeExamId]) {
      for (const dryRun of [true, false]) {
        const res = await b.api('POST', '/exams', { examId, trackId: bTrack, mode: 'custom', questionCount: 1, timeLimitS: null, dryRun });
        expect(res.statusCode, res.body).toBeLessThan(500);
        noLeak('exam id colidente', res);
        // B não passa a enxergar o simulado de A pelo id.
        const g = await b.api('GET', `/exams/${examId}`);
        expect(g.statusCode).toBe(404);
      }
    }
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id: s.activeExamId } });
    expect(row.userId).toBe(a.id);
    expect(row.trackId).toBe(s.trackId);
    const ga = ok(await a.api('GET', `/exams/${s.activeExamId}`)) as Json;
    expect(ga.status).toBe('in_progress');
  });

  it('B reutiliza o id da sessão de estudo de A: sem 5xx e a sessão de A continua dela', async () => {
    const res = await b.api('POST', '/study-sessions', {
      id: s.studySessionId,
      trackId: bTrack,
      startedAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
      durationS: 900,
      note: 'da B',
    });
    expect(res.statusCode).toBeLessThan(500);
    noLeak('sessão colidente', res);
    const row = await h.prisma.studySession.findUniqueOrThrow({ where: { id: s.studySessionId } });
    expect(row.userId).toBe(a.id);
    expect(row.durationS).toBe(1800);
  });

  it('B reutiliza o attemptId de A em questão própria: sem 5xx, sem vazar a correção de A', async () => {
    const res = await b.api('POST', `/questions/${bQuestion.id}/attempts`, {
      attemptId: s.attemptId,
      version: bQuestion.version,
      selectedOptionIds: [(bQuestion.options as Json[])[0]!.id],
      responseMs: 5,
    });
    expect(res.statusCode).toBeLessThan(500);
    noLeak('attempt colidente', res);
    const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: s.attemptId } });
    expect(row.userId).toBe(a.id);
    expect(row.questionId).toBe(s.questionIds[0]);
  });
});
