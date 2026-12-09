import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, deleteTestUser, nextIp, setupHarness, uniq } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';
import { dayOffset, findLeaks, ok, seedRich, snapshot } from './helpers/tenant-seed.js';
import type { Seed } from './helpers/tenant-seed.js';

// Contrato (ordem do orquestrador + commit f4a974a): cada conta só enxerga os próprios dados.
// Itens 2 (detector de vazamento), 4 (busca e filtros), 5 (tags), 7 (sessão/cookie), 8 (concorrência)
// e exclusão de conta. B é uma conta nova: qualquer número ≠ 0 em agregados é dado de A.

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let h: Harness;
let a: TestUser;
let b: TestUser;
let s: Seed;
const extraUsers: string[] = [];

beforeAll(async () => {
  h = await setupHarness();
  a = await addUser(h);
  b = await addUser(h);
  s = await seedRich(a);
}, 180_000);

afterAll(async () => {
  if (!h) return;
  for (const id of [a?.id, b?.id, ...extraUsers]) if (id) await deleteTestUser(h.prisma, id).catch(() => undefined);
  await h.close();
});

const needles = (): string[] => [...s.ids, s.mark];

function scanUrls(): string[] {
  const from = dayOffset(-40);
  const to = dayOffset(60);
  const m = s.mark;
  return [
    '/auth/me',
    '/tracks',
    '/tags',
    '/tags?q=alfa',
    `/tags?q=${m}`,
    '/tags?q=%25',
    '/tags?q=_',
    '/tags?q=%5B%5D',
    '/notes?tag=%25',
    '/cards?tag=%25',
    '/questions?tag=_',
    '/folders',
    '/notes?pageSize=100',
    '/cards?pageSize=100',
    '/questions?pageSize=100',
    '/exams?pageSize=100',
    '/exams?status=finished',
    '/exams?status=active',
    '/exams?status=abandoned',
    '/study-sessions?pageSize=100',
    `/study-sessions?from=${from}&to=${to}`,
    `/plan?from=${from}&to=${to}`,
    '/review/queue',
    '/review/queue?limit=50',
    '/dashboard/today',
    '/achievements',
    '/stats/weekly',
    '/settings',
    `/search?q=${m}`,
    `/search?q=${m}&type=note`,
    `/search?q=${m}&type=card`,
    `/search?q=${m}&type=question`,
    `/search?q=${m}&pageSize=100&page=1`,
    '/search?q=Enunciado',
    '/search?q=frente',
    '/search?q=corpo%20secreto',
    `/search?q=${encodeURIComponent(m.toUpperCase())}`,
    `/search?q=${encodeURIComponent(`%${m.slice(2, 8)}%`)}`,
    '/search?q=%25%25',
    "/search?q=%27%20OR%201%3D1%20--",
    '/questions/export?format=json',
    '/questions/export?format=csv',
    '/questions/export?format=csv&delimiter=;',
    // Filtros com ids/tags de A.
    `/notes?trackId=${s.trackId}`,
    `/notes?topicId=${s.topicId}`,
    `/notes?folderId=${s.folderId}`,
    `/notes?tag=${s.tagName}`,
    '/notes?tag=alfa',
    `/cards?noteId=${s.noteId}`,
    `/cards?trackId=${s.trackId}`,
    `/cards?topicId=${s.topicId}`,
    `/cards?tag=${s.tagName}`,
    '/cards?tag=alfa&state=new&type=reversible',
    `/questions?trackId=${s.trackId}`,
    `/questions?topicId=${s.childTopicId}`,
    `/questions?noteId=${s.noteId}`,
    `/questions?tag=${s.tagName}&type=single&difficulty=medium`,
    `/exams?trackId=${s.trackId}`,
    `/exams?trackId=${s.trackId}&status=finished`,
    `/study-sessions?trackId=${s.trackId}`,
    `/study-sessions?topicId=${s.topicId}`,
    `/plan?trackId=${s.trackId}&from=${from}&to=${to}`,
    `/search?q=${m}&trackId=${s.trackId}`,
    `/search?q=${m}&topicId=${s.topicId}`,
    `/search?q=${m}&tag=${s.tagName}`,
    `/search?q=alfa&tag=alfa`,
    `/questions/export?trackId=${s.trackId}`,
    `/questions/export?topicId=${s.topicId}&format=csv`,
    `/questions/export?tag=${s.tagName}`,
  ];
}

async function scan(u: TestUser): Promise<string[]> {
  const problems: string[] = [];
  for (const url of scanUrls()) {
    const res = await u.api('GET', url);
    if (res.statusCode >= 500) problems.push(`${url} -> ${res.statusCode}`);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const leaks = findLeaks(res.body, needles());
      if (leaks.length > 0) problems.push(`${url} -> 200 contém ${leaks.join(', ')} :: ${res.body.slice(0, 300)}`);
    }
  }
  return problems;
}

describe('2) detector de vazamento — B (conta nova) lendo tudo', () => {
  it('nenhuma resposta GET de B contém id, marcador ou e-mail de A', async () => {
    expect(await scan(b)).toEqual([]);
  });

  it('controle: A enxerga os próprios marcadores (o detector funciona)', async () => {
    const res = await a.api('GET', `/search?q=${s.mark}`);
    expect(res.statusCode).toBe(200);
    expect(findLeaks(res.body, [s.noteId, s.cardId, s.questionIds[0]!]).length).toBeGreaterThan(0);
    const exp = await a.api('GET', '/questions/export?format=json');
    expect(exp.body).toContain(s.mark);
  });

  it('agregados de B são zero (contagens não vazam dados de A)', async () => {
    const page = async (url: string) => (ok(await b.api('GET', url)) as Json).total as number;
    for (const url of ['/notes', '/cards', '/questions', '/exams', '/study-sessions', `/notes?tag=alfa`, `/cards?tag=${s.tagName}`]) {
      expect(await page(url), url).toBe(0);
    }
    expect((ok(await b.api('GET', '/tracks')) as Json).items).toEqual([]);
    expect((ok(await b.api('GET', '/tags')) as Json).items).toEqual([]);
    expect((ok(await b.api('GET', '/folders')) as Json).items).toEqual([]);
    expect((ok(await b.api('GET', `/plan?from=${dayOffset(-40)}&to=${dayOffset(60)}`)) as Json).items).toEqual([]);

    const q = ok(await b.api('GET', '/review/queue')) as Json;
    expect(q.items).toEqual([]);
    expect(q.counts).toMatchObject({ due: 0, new: 0, doneReview: 0, doneNew: 0 });

    const d = ok(await b.api('GET', '/dashboard/today')) as Json;
    expect(d.pending).toEqual({ review: 0, new: 0, total: 0 });
    expect([d.studiedMs, d.reviewsToday, d.streak, d.studyGoal.doneMs]).toEqual([0, 0, 0, 0]);

    const w = ok(await b.api('GET', '/stats/weekly')) as Json;
    for (const k of ['current', 'previous']) {
      for (const [key, v] of Object.entries(w[k] as Json)) expect(v, `${k}.${key}`).toBe(0);
    }

    const ach = ok(await b.api('GET', '/achievements')) as Json;
    expect(ach.unlocked).toBe(0);
    for (const it of ach.items as Json[]) {
      expect(it.progress, it.code).toBe(0);
      expect(it.unlockedAt, it.code).toBeNull();
    }
    const chk = ok(await b.api('POST', '/achievements/check')) as Json;
    expect(chk.newlyUnlocked).toEqual([]);

    const st = ok(await b.api('GET', '/settings')) as Json;
    expect(st.timezone).not.toBe('Asia/Tokyo');
    expect(st.dailyNewLimit).not.toBe(7);
    expect(st.dailyReviewLimit).not.toBe(77);
    expect(st.dailyStudyGoalMin).not.toBe(333);
    expect(st.reminderTime).not.toBe('06:45');
  });

  it('A continua com as próprias configurações e conquistas (B não alterou)', async () => {
    ok(await b.api('PATCH', '/settings', { timezone: 'Europe/Lisbon', dailyNewLimit: 3 }));
    const st = ok(await a.api('GET', '/settings')) as Json;
    expect(st).toMatchObject({ timezone: 'Asia/Tokyo', dailyNewLimit: 7, dailyStudyGoalMin: 333, reminderTime: '06:45' });
    const achA = ok(await a.api('GET', '/achievements')) as Json;
    expect(achA.unlocked).toBeGreaterThan(0);
  });

  it('stats/plano na trilha PRÓPRIA de B não incluem temas/questões/simulados de A', async () => {
    const t = (ok(await b.api('POST', '/tracks', { name: uniq('tB') })) as Json).id as string;
    ok(await b.api('PATCH', `/tracks/${t}`, { examDate: dayOffset(20) }));
    // Mesmo nome de tema de A na trilha de B.
    ok(await b.api('POST', '/topics', { trackId: t, name: s.topicName }));
    const p = ok(await b.api('GET', `/stats/tracks/${t}/progress`)) as Json;
    expect(findLeaks(JSON.stringify(p), s.ids)).toEqual([]);
    for (const tp of p.topics as Json[]) {
      expect(tp.questions.total).toBe(0);
      expect(tp.cards.total).toBe(0);
      expect(tp.studyMs).toBe(0);
    }
    expect(p.track.lastScore).toBeNull();
    const e = ok(await b.api('GET', `/stats/tracks/${t}/exams`)) as Json;
    expect(e.items).toEqual([]);
    const plan = ok(await b.api('POST', `/tracks/${t}/plan/generate`, { dailyMinutes: 60 })) as Json;
    expect(findLeaks(JSON.stringify(plan), s.ids)).toEqual([]);
    const dry = await b.api('POST', '/exams', { examId: randomUUID(), trackId: t, mode: 'blueprint', questionCount: 5, timeLimitS: null, dryRun: true });
    expect(dry.statusCode).toBeLessThan(500);
    if (dry.statusCode === 200) expect((dry.json() as Json).available).toBe(0);
  });
});

describe('4) busca e filtros', () => {
  it('/search pelo marcador de A devolve 0 itens para B (todas as combinações)', async () => {
    for (const q of [s.mark, s.mark.toUpperCase(), `Nota ${s.mark}`, `frente ${s.mark}`, `Enunciado ${s.mark}`]) {
      for (const type of ['all', 'note', 'card', 'question']) {
        const r = ok(await b.api('GET', `/search?q=${encodeURIComponent(q)}&type=${type}&pageSize=100`)) as Json;
        expect(r.items, `${q}/${type}`).toEqual([]);
        expect(r.hasMore).toBe(false);
      }
    }
  });

  it('filtros por ids de A retornam vazio ou 404 para B', async () => {
    const urls = [
      `/notes?trackId=${s.trackId}`,
      `/notes?topicId=${s.topicId}`,
      `/notes?folderId=${s.folderId}`,
      `/cards?noteId=${s.noteId}`,
      `/cards?trackId=${s.trackId}`,
      `/questions?trackId=${s.trackId}`,
      `/questions?noteId=${s.noteId}`,
      `/exams?trackId=${s.trackId}`,
      `/study-sessions?trackId=${s.trackId}`,
    ];
    for (const u of urls) {
      const r = await b.api('GET', u);
      expect([200, 404], u).toContain(r.statusCode);
      if (r.statusCode === 200) {
        expect((r.json() as Json).total, u).toBe(0);
      }
    }
  });
});

describe('5) tags com o mesmo nome em contas diferentes', () => {
  it('"alfa" em A e em B: cada um vê só a sua; apagar a de B não afeta A (e vice-versa)', async () => {
    const nb = ok(await b.api('POST', '/notes', { title: uniq('nB'), bodyMd: 'x', tags: ['alfa', 'Beta-Comum'] })) as Json;
    const na = ok(await a.api('POST', '/notes', { title: uniq('nA'), bodyMd: 'x', tags: ['beta-comum'] })) as Json;

    const tagsB = (ok(await b.api('GET', '/tags?q=alfa')) as Json).items as Json[];
    expect(tagsB.map((t) => t.name)).toEqual(['alfa']);
    const alfaB = tagsB[0]!.id as string;
    expect(s.tagIds.map((x) => x.toLowerCase())).not.toContain(alfaB.toLowerCase());

    const listB = ok(await b.api('GET', '/notes?tag=alfa')) as Json;
    expect((listB.items as Json[]).map((n) => n.id)).toEqual([nb.id]);

    expect((await b.api('DELETE', `/tags/${alfaB}`)).statusCode).toBe(204);
    const tagsA = (ok(await a.api('GET', '/tags?q=alfa')) as Json).items as Json[];
    expect(tagsA.map((t) => t.name)).toEqual(['alfa']);
    const noteA = ok(await a.api('GET', `/notes/${s.noteId}`)) as Json;
    expect(noteA.tags).toContain('alfa');
    expect(((ok(await a.api('GET', '/cards?tag=alfa')) as Json).total as number)).toBeGreaterThan(0);
    expect(((ok(await a.api('GET', '/questions?tag=alfa')) as Json).total as number)).toBe(4);

    // A apaga a "beta-comum" dela: a de B continua.
    const betaA = ((ok(await a.api('GET', '/tags?q=beta-comum')) as Json).items as Json[])[0]!;
    expect((await a.api('DELETE', `/tags/${betaA.id}`)).statusCode).toBe(204);
    const betaB = (ok(await b.api('GET', '/tags?q=beta')) as Json).items as Json[];
    expect(betaB).toHaveLength(1);
    expect(betaB[0]!.id).not.toBe(betaA.id);
    expect(((ok(await b.api('GET', `/notes/${nb.id}`)) as Json).tags as string[]).map((t) => t.toLowerCase())).toContain('beta-comum');
    expect((ok(await a.api('GET', `/notes/${na.id}`)) as Json).tags).toEqual([]);
  });

  it('B não apaga a tag de A pelo id (nem com caixa diferente)', async () => {
    for (const id of s.tagIds) {
      expect((await b.api('DELETE', `/tags/${id}`)).statusCode).toBe(404);
      expect([400, 404]).toContain((await b.api('DELETE', `/tags/${id.toUpperCase()}`)).statusCode);
    }
    const tagsA = (ok(await a.api('GET', '/tags')) as Json).items as Json[];
    expect(tagsA.map((t) => t.name)).toEqual(expect.arrayContaining(['alfa', s.tagName]));
  });
});

describe('7) sessão e cookie', () => {
  const COOKIE = 'cortex_session';
  const rawValue = (u: TestUser): string => decodeURIComponent(u.cookie.slice(COOKIE.length + 1));
  const withCookie = (value: string, url = '/auth/me') =>
    h.app.inject({ method: 'GET', url: `/api/v1${url}`, remoteAddress: nextIp(), headers: { cookie: `${COOKIE}=${encodeURIComponent(value)}` } });

  it('cookie de C não funciona depois do logout de C', async () => {
    const c = await addUser(h);
    extraUsers.push(c.id);
    expect((await c.api('GET', '/auth/me')).statusCode).toBe(200);
    const out = await c.api('POST', '/auth/logout');
    expect(out.statusCode).toBe(204);
    expect((await c.api('GET', '/auth/me')).statusCode).toBe(401);
    expect((await c.api('GET', '/notes')).statusCode).toBe(401);
  });

  it('cookie adulterado (assinatura ou payload) → 401', async () => {
    const v = rawValue(a);
    const dot = v.lastIndexOf('.');
    expect(dot).toBeGreaterThan(0);
    const payload = v.slice(0, dot);
    const sig = v.slice(dot + 1);
    const flip = (ch: string) => (ch === 'A' ? 'B' : 'A');
    const variants = [
      `${payload}.${sig.slice(0, -1)}${flip(sig.at(-1)!)}`,
      `${payload.slice(0, -1)}${flip(payload.at(-1)!)}.${sig}`,
      payload,
      `${payload}.`,
      `.${sig}`,
      `${payload}.${sig}.${sig}`,
    ];
    for (const val of variants) {
      const res = await withCookie(val);
      expect(res.statusCode, val).toBe(401);
    }
  });

  it('cookie de A com o userId de B (payload trocado) ou com a assinatura de B → 401', async () => {
    const va = rawValue(a);
    const vb = rawValue(b);
    const pa = va.slice(0, va.lastIndexOf('.'));
    const sa = va.slice(va.lastIndexOf('.') + 1);
    const pb = vb.slice(0, vb.lastIndexOf('.'));
    const sb = vb.slice(vb.lastIndexOf('.') + 1);
    const variants = [`${pa}.${sb}`, `${pb}.${sa}`];
    for (const [from, to] of [
      [a.id, b.id],
      [a.id.toLowerCase(), b.id.toLowerCase()],
      [a.id.toUpperCase(), b.id.toUpperCase()],
    ] as const) {
      if (pa.includes(from)) variants.push(`${pa.split(from).join(to)}.${sa}`);
    }
    // Payload em base64? troca dentro do decodificado também.
    try {
      const dec = Buffer.from(pa, 'base64url').toString('utf8');
      if (dec.toLowerCase().includes(a.id.toLowerCase())) {
        const swapped = dec.split(a.id).join(b.id).split(a.id.toLowerCase()).join(b.id.toLowerCase());
        variants.push(`${Buffer.from(swapped).toString('base64url')}.${sa}`);
      }
    } catch {
      /* payload não é base64 */
    }
    for (const val of variants) {
      const res = await withCookie(val);
      expect(res.statusCode, val).toBe(401);
    }
    // Cookies originais seguem válidos e cada um é a própria conta.
    expect(((await a.api('GET', '/auth/me')).json() as Json).user.id).toBe(a.id);
    expect(((await b.api('GET', '/auth/me')).json() as Json).user.id).toBe(b.id);
  });

  it('dois cookies (A e B) na mesma requisição não misturam contas', async () => {
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/v1/notes?pageSize=100',
      remoteAddress: nextIp(),
      headers: { cookie: `${b.cookie}; ${a.cookie}` },
    });
    expect(res.statusCode).toBeLessThan(500);
    if (res.statusCode === 200) {
      const titles = ((res.json() as Json).items as Json[]).map((n) => n.title as string);
      const hasA = titles.some((t) => t.includes(s.mark));
      const hasB = titles.some((t) => !t.includes(s.mark));
      expect(hasA && hasB, 'resposta mistura notas de A e B').toBe(false);
    }
  });

  it('B não assume o e-mail de A (PATCH /auth/me) e A continua entrando', async () => {
    const res = await b.api('PATCH', '/auth/me', { email: a.email, currentPassword: b.password });
    expect(res.statusCode).toBe(409);
    const res2 = await b.api('PATCH', '/auth/me', { email: a.email.toUpperCase(), currentPassword: b.password });
    expect(res2.statusCode).toBe(409);
    const login = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: a.email, password: a.password },
      remoteAddress: nextIp(),
    });
    expect(login.statusCode).toBe(200);
    expect((login.json() as Json).user.id).toBe(a.id);
  });

  it('exclusão da conta C apaga só os dados de C; A fica intacta', async () => {
    const before = await snapshot(a, s);
    const c = await addUser(h);
    extraUsers.push(c.id);
    const cs = await seedRich(c);
    const del = await c.api('POST', '/auth/me/delete', { password: c.password });
    expect(del.statusCode).toBe(204);
    expect((await c.api('GET', '/notes')).statusCode).toBe(401);
    const after = await snapshot(a, s);
    expect(after).toEqual(before);
    expect(await h.prisma.note.count({ where: { id: cs.noteId } })).toBe(0);
    expect(await h.prisma.note.count({ where: { id: s.noteId } })).toBe(1);
  }, 120_000);
});

describe('8) concorrência entre A e B nas mesmas rotas de escrita', () => {
  it('criação simultânea de notas com a mesma tag: sem 5xx, sem cruzar dono', async () => {
    const tag = `conc-${randomUUID().slice(0, 8)}`;
    const reqs = Array.from({ length: 12 }, (_, i) => {
      const u = i % 2 === 0 ? a : b;
      return u.api('POST', '/notes', { title: `${i % 2 === 0 ? 'A' : 'B'}-${tag}-${i}`, bodyMd: 'x', tags: [tag] });
    });
    const res = await Promise.all(reqs);
    const statuses = res.map((r) => r.statusCode);
    expect(statuses.filter((c) => c >= 500), JSON.stringify(res.map((r) => r.body.slice(0, 120)))).toEqual([]);
    for (const [u, who] of [
      [a, 'A'],
      [b, 'B'],
    ] as const) {
      const tags = (ok(await u.api('GET', `/tags?q=${tag}`)) as Json).items as Json[];
      expect(tags, who).toHaveLength(1);
      const notes = ok(await u.api('GET', `/notes?tag=${tag}&pageSize=100`)) as Json;
      const titles = (notes.items as Json[]).map((n) => n.title as string);
      expect(titles.every((t) => t.startsWith(`${who}-`)), `${who}: ${titles.join(',')}`).toBe(true);
    }
    const ta = ((ok(await a.api('GET', `/tags?q=${tag}`)) as Json).items as Json[])[0]!.id;
    const tb = ((ok(await b.api('GET', `/tags?q=${tag}`)) as Json).items as Json[])[0]!.id;
    expect(ta).not.toBe(tb);
  });

  it('A e B criando simulado com o MESMO examId ao mesmo tempo: um dono só, sem 5xx', async () => {
    const tb = (ok(await b.api('POST', '/tracks', { name: uniq('tB') })) as Json).id as string;
    const tp = (ok(await b.api('POST', '/topics', { trackId: tb, name: uniq('x') })) as Json).id as string;
    ok(
      await b.api('POST', '/questions', {
        type: 'true_false',
        statementMd: uniq('qb'),
        correctAnswer: true,
        topicId: tp,
      }),
    );
    // A precisa de trilha sem simulado ativo.
    const ta = (ok(await a.api('POST', '/tracks', { name: uniq('tA2') })) as Json).id as string;
    const tpa = (ok(await a.api('POST', '/topics', { trackId: ta, name: uniq('x') })) as Json).id as string;
    ok(await a.api('POST', '/questions', { type: 'true_false', statementMd: uniq('qa'), correctAnswer: false, topicId: tpa }));

    const examId = randomUUID();
    const [ra, rb] = await Promise.all([
      a.api('POST', '/exams', { examId, trackId: ta, mode: 'custom', questionCount: 1, timeLimitS: null }),
      b.api('POST', '/exams', { examId, trackId: tb, mode: 'custom', questionCount: 1, timeLimitS: null }),
    ]);
    expect([ra.statusCode, rb.statusCode].filter((c) => c >= 500), `${ra.body} | ${rb.body}`).toEqual([]);
    const row = await h.prisma.exam.findUniqueOrThrow({ where: { id: examId } });
    const owner = row.userId === a.id ? a : b;
    const other = owner === a ? b : a;
    expect(row.trackId).toBe(owner === a ? ta : tb);
    expect((await owner.api('GET', `/exams/${examId}`)).statusCode).toBe(200);
    expect((await other.api('GET', `/exams/${examId}`)).statusCode).toBe(404);
    await owner.api('DELETE', `/exams/${examId}`);
  });

  it('A e B gravando a MESMA sessão de estudo (id) ao mesmo tempo: um dono só, sem 5xx', async () => {
    const tb = (ok(await b.api('POST', '/tracks', { name: uniq('tB') })) as Json).id as string;
    const id = randomUUID();
    const startedAt = new Date(Date.now() - 4 * 3600_000).toISOString();
    const [ra, rb] = await Promise.all([
      a.api('POST', '/study-sessions', { id, trackId: s.trackId, startedAt, durationS: 600, note: 'A' }),
      b.api('POST', '/study-sessions', { id, trackId: tb, startedAt, durationS: 900, note: 'B' }),
    ]);
    expect([ra.statusCode, rb.statusCode].filter((c) => c >= 500), `${ra.body} | ${rb.body}`).toEqual([]);
    const row = await h.prisma.studySession.findUniqueOrThrow({ where: { id } });
    if (row.userId === a.id) {
      expect([row.note, row.durationS, row.trackId]).toEqual(['A', 600, s.trackId]);
      expect(findLeaks(rb.body, ['"note":"A"'])).toEqual([]);
    } else {
      expect([row.note, row.durationS, row.trackId]).toEqual(['B', 900, tb]);
      expect(findLeaks(ra.body, ['"note":"B"'])).toEqual([]);
    }
  });

  it('PATCH /settings em paralelo por A e B: cada um mantém os próprios valores', async () => {
    const reqs = Array.from({ length: 16 }, (_, i) =>
      i % 2 === 0
        ? a.api('PATCH', '/settings', { dailyNewLimit: 11, timezone: 'Asia/Tokyo' })
        : b.api('PATCH', '/settings', { dailyNewLimit: 22, timezone: 'Europe/Lisbon' }),
    );
    const res = await Promise.all(reqs);
    expect(res.filter((r) => r.statusCode >= 500).map((r) => r.body)).toEqual([]);
    expect(ok(await a.api('GET', '/settings'))).toMatchObject({ dailyNewLimit: 11, timezone: 'Asia/Tokyo' });
    expect(ok(await b.api('GET', '/settings'))).toMatchObject({ dailyNewLimit: 22, timezone: 'Europe/Lisbon' });
  });

  it('leituras paralelas misturadas (A e B, várias rotas) nunca trazem dados do outro', async () => {
    const urls = ['/notes?pageSize=100', '/cards?pageSize=100', '/questions?pageSize=100', '/tags', '/tracks', `/search?q=${s.mark}`];
    const reqs = Array.from({ length: 36 }, (_, i) => ({ who: i % 2 === 0 ? 'A' : 'B', url: urls[i % urls.length]! }));
    const res = await Promise.all(reqs.map((r) => (r.who === 'A' ? a : b).api('GET', r.url)));
    res.forEach((r, i) => {
      expect(r.statusCode).toBe(200);
      if (reqs[i]!.who === 'B') expect(findLeaks(r.body, needles()), reqs[i]!.url).toEqual([]);
    });
  });
});
