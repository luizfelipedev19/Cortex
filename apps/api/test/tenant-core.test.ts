import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAsUser, TenantContextError } from '../src/lib/tenant.js';
import { addUser, deleteTestUser, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

let h: Harness;
let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  h = await setupHarness();
  a = await addUser(h);
  b = await addUser(h);
});

afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, a.id);
  await deleteTestUser(h.prisma, b.id);
  await h.close();
});

describe('contexto de usuário por requisição', () => {
  it('requisições simultâneas de contas diferentes nunca se misturam (40 em paralelo)', async () => {
    const mark = randomUUID().slice(0, 8);
    await Promise.all([
      ...Array.from({ length: 6 }, (_, i) => a.api('POST', '/notes', { title: `A-${mark}-${i}`, bodyMd: 'x' })),
      ...Array.from({ length: 6 }, (_, i) => b.api('POST', '/notes', { title: `B-${mark}-${i}`, bodyMd: 'x' })),
    ]);
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? a : b).api('GET', '/notes?pageSize=100').then((r) => ({ who: i % 2 === 0 ? 'A' : 'B', body: r.json() as { items: { title: string }[] } }))),
    );
    for (const { who, body } of results) {
      const mine = body.items.filter((n) => n.title.includes(mark));
      expect(mine).toHaveLength(6);
      expect(mine.every((n) => n.title.startsWith(`${who}-`))).toBe(true);
    }
  });

  it('consulta a dados de usuário FORA de uma requisição falha em vez de vazar', async () => {
    await expect(h.app.prisma.track.findMany()).rejects.toBeInstanceOf(TenantContextError);
    await expect(h.app.prisma.note.count()).rejects.toBeInstanceOf(TenantContextError);
    await expect(h.app.prisma.card.deleteMany({})).rejects.toBeInstanceOf(TenantContextError);
  });

  it('a mesma consulta, dentro do contexto de A, só devolve dados de A', async () => {
    const t = uniq('trilha');
    await a.api('POST', '/tracks', { name: `A ${t}` });
    await b.api('POST', '/tracks', { name: `B ${t}` });
    const names = await runAsUser(a.id, async () => (await h.app.prisma.track.findMany()).map((x) => x.name));
    expect(names).toContain(`A ${t}`);
    expect(names).not.toContain(`B ${t}`);
  });
});

describe('escrita sempre no nome do dono da requisição', () => {
  it('um userId forjado no create é ignorado (vale o dono do contexto)', async () => {
    const row = await runAsUser(a.id, () =>
      h.app.prisma.track.create({ data: { name: uniq('forjado'), userId: b.id } }),
    );
    expect(row.userId).toBe(a.id);
  });

  it('update não consegue passar a linha para outro dono', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('mover') })).json();
    await runAsUser(a.id, () => h.app.prisma.track.update({ where: { id: t.id }, data: { userId: b.id, name: 'renomeada' } }));
    const row = await h.prisma.track.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.userId).toBe(a.id);
    expect(row.name).toBe('renomeada');
  });

  it('B não atualiza nem apaga linha de A pelo cliente com escopo (updateMany/deleteMany contam 0)', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('alheia') })).json();
    const upd = await runAsUser(b.id, () => h.app.prisma.track.updateMany({ where: { id: t.id }, data: { name: 'invadida' } }));
    const del = await runAsUser(b.id, () => h.app.prisma.track.deleteMany({ where: { id: t.id } }));
    expect(upd.count).toBe(0);
    expect(del.count).toBe(0);
    expect((await h.prisma.track.findUniqueOrThrow({ where: { id: t.id } })).name).not.toBe('invadida');
  });

  it('upsert em linha de outro dono não sobrescreve: cria a do próprio ou falha', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('up') })).json();
    const res = await runAsUser(b.id, () =>
      h.app.prisma.track
        .upsert({ where: { id: t.id }, create: { id: t.id, userId: b.id, name: 'tomada' }, update: { name: 'tomada' } })
        .then(() => 'ok', () => 'erro'),
    );
    expect(res).toBe('erro'); // id já existe (de A): a criação do B colide
    expect((await h.prisma.track.findUniqueOrThrow({ where: { id: t.id } })).name).not.toBe('tomada');
  });

  it('escrita aninhada que aponta para linhas existentes é recusada', async () => {
    const q = (await a.api('POST', '/questions', {
      type: 'single', statementMd: uniq('q'),
      options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }],
    })).json();
    await expect(
      runAsUser(b.id, () =>
        h.app.prisma.question.create({
          data: { type: 'single', statementMd: 'x', preview: 'x', searchText: 'x', statementHash: 'x', options: { connect: [{ id: q.options[0].id }] } } as never,
        }),
      ),
    ).rejects.toThrow(/aninhada|connect/i);
  });
});

describe('referências para linhas de outra conta (FK)', () => {
  it('o cliente recusa uma FK que aponta para linha de outro dono (fora de transação)', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('alvo') })).json();
    const topicA = (await a.api('POST', '/topics', { trackId: t.id, name: 'tema de A' })).json();
    await expect(
      runAsUser(b.id, () =>
        h.app.prisma.card.create({
          data: { userId: b.id, type: 'basic', frontMd: 'f', backMd: 'b', preview: 'f', topicId: topicA.id },
        }),
      ),
    ).rejects.toMatchObject({ code: 'invalid_reference' });
  });

  it('pela API: nota, card, questão, sessão e plano de B não referenciam coisas de A', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('alvo') })).json();
    const topicA = (await a.api('POST', '/topics', { trackId: t.id, name: 'tema de A' })).json();
    const noteA = (await a.api('POST', '/notes', { title: uniq('n'), bodyMd: 'x' })).json();
    const folderA = (await a.api('POST', '/folders', { name: 'pasta de A' })).json();

    const cases: [string, Promise<{ statusCode: number }>][] = [
      ['nota -> tema de A', b.api('POST', '/notes', { title: 'x', bodyMd: 'x', topicIds: [topicA.id] })],
      ['nota -> pasta de A', b.api('POST', '/notes', { title: 'x', bodyMd: 'x', folderId: folderA.id })],
      ['card -> tema de A', b.api('POST', '/cards', { type: 'basic', frontMd: 'f', backMd: 'b', topicId: topicA.id })],
      ['card -> nota de A', b.api('POST', '/cards', { type: 'basic', frontMd: 'f', backMd: 'b', noteId: noteA.id })],
      ['questão -> tema de A', b.api('POST', '/questions', { type: 'true_false', statementMd: uniq('q'), correctAnswer: true, topicId: topicA.id })],
      ['questão -> nota de A', b.api('POST', '/questions', { type: 'true_false', statementMd: uniq('q'), correctAnswer: true, noteId: noteA.id })],
      ['tema -> trilha de A', b.api('POST', '/topics', { trackId: t.id, name: 'x' })],
      ['domínio -> trilha de A', b.api('POST', `/tracks/${t.id}/domains`, { name: 'x', weightPercent: 10 })],
      ['sessão -> trilha de A', b.api('POST', '/study-sessions', { id: randomUUID(), trackId: t.id, startedAt: new Date(Date.now() - 7200_000).toISOString(), durationS: 600 })],
      ['plano -> trilha de A', b.api('POST', `/tracks/${t.id}/plan/generate`, { dailyMinutes: 60 })],
      ['pasta -> pasta-mãe de A', b.api('POST', '/folders', { name: 'x', parentId: folderA.id })],
    ];
    for (const [label, p] of cases) {
      const res = await p;
      expect([400, 404], label).toContain(res.statusCode);
    }
  });
});

describe('ids escolhidos pelo cliente que colidem com os de outra conta', () => {
  it('B reutilizar o id de uma sessão de estudo de A: sem erro 5xx e a linha de A não muda', async () => {
    const t = (await a.api('POST', '/tracks', { name: uniq('t') })).json();
    const id = randomUUID();
    const startedAt = new Date(Date.now() - 7200_000).toISOString();
    const first = await a.api('POST', '/study-sessions', { id, trackId: t.id, startedAt, durationS: 600, note: 'da A' });
    expect([200, 201]).toContain(first.statusCode);

    const tb = (await b.api('POST', '/tracks', { name: uniq('t') })).json();
    const res = await b.api('POST', '/study-sessions', { id, trackId: tb.id, startedAt, durationS: 1200, note: 'da B' });
    expect(res.statusCode).toBeLessThan(500);
    expect(JSON.stringify(res.json())).not.toContain('da A');
    const row = await h.prisma.studySession.findUniqueOrThrow({ where: { id } });
    expect(row.userId).toBe(a.id);
    expect(row.note).toBe('da A');
    expect(row.durationS).toBe(600);
  });

  it('B reutilizar o attemptId de A: sem 5xx, sem vazar e sem sobrescrever', async () => {
    const qa = (await a.api('POST', '/questions', {
      type: 'single', statementMd: uniq('q'),
      options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }],
    })).json();
    const qb = (await b.api('POST', '/questions', {
      type: 'single', statementMd: uniq('q'),
      options: [{ textMd: 'a', isCorrect: true }, { textMd: 'b', isCorrect: false }],
    })).json();
    const attemptId = randomUUID();
    expect((await a.api('POST', `/questions/${qa.id}/attempts`, { attemptId, version: qa.version, selectedOptionIds: [qa.options[0].id], responseMs: 100 })).statusCode).toBe(201);

    const res = await b.api('POST', `/questions/${qb.id}/attempts`, { attemptId, version: qb.version, selectedOptionIds: [qb.options[1].id], responseMs: 100 });
    expect(res.statusCode).toBeLessThan(500);
    const row = await h.prisma.questionAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row.userId).toBe(a.id);
    expect(row.questionId).toBe(qa.id);
    expect(row.isCorrect).toBe(true);
  });
});
