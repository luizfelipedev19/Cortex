import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHarness, addUser, deleteTestUser } from './helpers/session.js';
import type { Harness, TestUser } from './helpers/session.js';

// O `inject` do Fastify não passa pelo socket: o corpo chega junto com a requisição. Em produção ele chega
// depois, por eventos do socket, que rodam fora do contexto aberto cedo no ciclo. Estes testes usam um
// servidor HTTP de verdade para garantir que o dono da requisição continua disponível ao handler.
let h: Harness;
let u: TestUser;
let port = 0;

function rawRequest(opts: { method: string; path: string; cookie: string; chunks?: string[]; delayMs?: number }) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const body = (opts.chunks ?? []).join('');
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: opts.method,
        path: `/api/v1${opts.path}`,
        headers: {
          cookie: opts.cookie,
          ...(opts.chunks ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
      },
    );
    req.on('error', reject);
    (async () => {
      for (const chunk of opts.chunks ?? []) {
        req.write(chunk);
        await new Promise((r) => setTimeout(r, opts.delayMs ?? 40));
      }
      req.end();
    })().catch(reject);
  });
}

beforeAll(async () => {
  h = await setupHarness();
  u = await addUser(h);
  await h.app.listen({ port: 0, host: '127.0.0.1' });
  port = (h.app.server.address() as AddressInfo).port;
});

afterAll(async () => {
  if (!h) return;
  await deleteTestUser(h.prisma, u.id);
  await h.close();
});

describe('contexto do usuário em requisições HTTP reais', () => {
  it('POST com corpo em pedaços (cliente lento) grava no nome do dono', async () => {
    const json = JSON.stringify({ title: 'nota lenta', bodyMd: 'x'.repeat(5000) });
    const half = Math.floor(json.length / 2);
    const res = await rawRequest({
      method: 'POST',
      path: '/notes',
      cookie: u.cookie,
      chunks: [json.slice(0, half), json.slice(half)],
    });
    expect(res.status).toBe(201);
    const note = JSON.parse(res.body) as { id: string };
    const row = await h.prisma.note.findUniqueOrThrow({ where: { id: note.id } });
    expect(row.userId).toBe(u.id);
  });

  it('GET simples e POST de corpo pequeno continuam funcionando', async () => {
    const get = await rawRequest({ method: 'GET', path: '/notes', cookie: u.cookie });
    expect(get.status).toBe(200);
    const post = await rawRequest({ method: 'POST', path: '/folders', cookie: u.cookie, chunks: [JSON.stringify({ name: 'F' })] });
    expect(post.status).toBe(201);
  });

  it('exportação grande em fluxo (várias páginas) chega completa e só com dados do dono', async () => {
    const t = (await u.api('POST', '/tracks', { name: 'exp' })).json();
    const topic = (await u.api('POST', '/topics', { trackId: t.id, name: 'T' })).json();
    const n = 620; // mais que uma página de exportação
    const items = Array.from({ length: n }, (_, i) => ({
      type: 'true_false', statementMd: `pergunta de exportação ${i}`, correctAnswer: true, topic: 'T', explanationMd: '',
    }));
    const imp = await u.api('POST', '/questions/import', {
      format: 'json', trackId: t.id, dryRun: false,
      content: JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), questions: items }),
    });
    expect(imp.statusCode).toBe(200);
    // um segundo usuário com questões próprias, para provar que não entram no arquivo
    await h.api('POST', '/questions', { type: 'true_false', statementMd: 'DO OUTRO USUARIO', correctAnswer: true });

    const res = await rawRequest({ method: 'GET', path: `/questions/export?format=json&topicId=${topic.id}`, cookie: u.cookie });
    expect(res.status).toBe(200);
    const doc = JSON.parse(res.body) as { questions: { statementMd: string }[] };
    expect(doc.questions).toHaveLength(n);
    expect(res.body).not.toContain('DO OUTRO USUARIO');
  });

  it('importações: uma conta ocupada não bloqueia as outras', { timeout: 60_000 }, async () => {
    // duas contas importando ao mesmo tempo nunca devem receber import_in_progress uma da outra
    const other = await addUser(h);
    try {
      const t1 = (await u.api('POST', '/tracks', { name: 'i1' })).json();
      const t2 = (await other.api('POST', '/tracks', { name: 'i2' })).json();
      const doc = (k: string) => JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), questions: Array.from({ length: 300 }, (_, i) => ({ type: 'true_false', statementMd: `${k} ${i}`, correctAnswer: true })) });
      const [a, b] = await Promise.all([
        u.api('POST', '/questions/import', { format: 'json', trackId: t1.id, content: doc('a'), dryRun: false }),
        other.api('POST', '/questions/import', { format: 'json', trackId: t2.id, content: doc('b'), dryRun: false }),
      ]);
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
    } finally {
      await deleteTestUser(h.prisma, other.id);
    }
  });
});
