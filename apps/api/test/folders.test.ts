import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_FOLDER_DEPTH, folderSchema, foldersResponseSchema, noteSchema } from '@cortex/shared';
import type { Folder } from '@cortex/shared';
import { setupHarness, uniq } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

let h: Harness;
const folderIds = new Set<string>();
const noteIds = new Set<string>();

async function mkFolder(name: string, parentId?: string | null): Promise<Folder> {
  const res = await h.api('POST', '/folders', { name, parentId });
  expect(res.statusCode).toBe(201);
  const f = folderSchema.parse(res.json());
  folderIds.add(f.id);
  return f;
}

async function mkNote(folderId: string | null, position?: number) {
  const res = await h.api('POST', '/notes', { title: uniq('fn'), bodyMd: 'x', folderId, position });
  expect(res.statusCode).toBe(201);
  const n = noteSchema.parse(res.json());
  noteIds.add(n.id);
  return n;
}

beforeAll(async () => {
  h = await setupHarness();
});

afterAll(async () => {
  if (!h) return;
  await h.prisma.note.deleteMany({ where: { id: { in: [...noteIds] } } });
  // Filhas antes das mães (FK sem cascade).
  for (let guard = 0; guard < 20 && folderIds.size; guard++) {
    await h.prisma.folder.deleteMany({
      where: { id: { in: [...folderIds] }, children: { none: {} } },
    });
    const left = await h.prisma.folder.findMany({
      where: { id: { in: [...folderIds] } },
      select: { id: true },
    });
    folderIds.clear();
    left.forEach((f) => folderIds.add(f.id));
  }
  await h.close();
});

describe('pastas', () => {
  it('exige autenticação', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/folders' });
    expect(res.statusCode).toBe(401);
  });

  it('cria, lista e numera irmãos em sequência', async () => {
    const root = await mkFolder(uniq('raiz'));
    const a = await mkFolder('A', root.id);
    const b = await mkFolder('B', root.id);
    expect(b.position).toBe(a.position + 1);
    const list = foldersResponseSchema.parse((await h.api('GET', '/folders')).json());
    expect(list.items.filter((f) => f.parentId === root.id).map((f) => f.name)).toEqual(['A', 'B']);
  });

  it('rejeita nome vazio e pai inexistente', async () => {
    expect((await h.api('POST', '/folders', { name: '   ' })).statusCode).toBe(400);
    const res = await h.api('POST', '/folders', {
      name: 'x',
      parentId: '00000000-0000-4000-8000-000000000000',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('invalid_folder');
  });

  it('renomeia e reordena', async () => {
    const f = await mkFolder(uniq('ren'));
    const res = await h.api('PATCH', `/folders/${f.id}`, { name: 'Novo', position: 7 });
    expect(res.statusCode).toBe(200);
    expect(folderSchema.parse(res.json())).toMatchObject({ name: 'Novo', position: 7 });
  });

  it('não move para si mesma nem para um descendente (ciclo)', async () => {
    const a = await mkFolder(uniq('ca'));
    const b = await mkFolder('b', a.id);
    const c = await mkFolder('c', b.id);
    for (const target of [a.id, c.id]) {
      const res = await h.api('PATCH', `/folders/${a.id}`, { parentId: target });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('folder_cycle');
    }
    // Mover para a raiz é permitido.
    const ok = await h.api('PATCH', `/folders/${c.id}`, { parentId: null });
    expect(ok.statusCode).toBe(200);
    expect(folderSchema.parse(ok.json()).parentId).toBeNull();
  });

  it('respeita a profundidade máxima ao criar e ao mover subárvores', async () => {
    let cur = await mkFolder(uniq('deep'));
    for (let i = 1; i < MAX_FOLDER_DEPTH; i++) cur = await mkFolder(`n${i}`, cur.id);
    const tooDeep = await h.api('POST', '/folders', { name: 'x', parentId: cur.id });
    expect(tooDeep.statusCode).toBe(400);
    expect(tooDeep.json().error).toBe('folder_too_deep');

    const sub = await mkFolder(uniq('sub'));
    await mkFolder('filha', sub.id);
    const move = await h.api('PATCH', `/folders/${sub.id}`, { parentId: cur.id });
    expect(move.statusCode).toBe(400);
  });

  it('DELETE: 409 com subpasta ou nota; 204 quando vazia; 404 depois', async () => {
    const p = await mkFolder(uniq('del'));
    const child = await mkFolder('f', p.id);
    expect((await h.api('DELETE', `/folders/${p.id}`)).statusCode).toBe(409);

    const n = await mkNote(child.id);
    expect((await h.api('DELETE', `/folders/${child.id}`)).statusCode).toBe(409);

    // Nota na lixeira não bloqueia: a pasta é liberada e a nota solta do vínculo.
    expect((await h.api('DELETE', `/notes/${n.id}`)).statusCode).toBe(204);
    expect((await h.api('DELETE', `/folders/${child.id}`)).statusCode).toBe(204);
    expect((await h.api('DELETE', `/folders/${p.id}`)).statusCode).toBe(204);
    expect((await h.api('DELETE', `/folders/${p.id}`)).statusCode).toBe(404);
  });
});

describe('notas em pastas', () => {
  it('cria e move nota entre pastas; folderId inexistente é 400', async () => {
    const f1 = await mkFolder(uniq('nf1'));
    const f2 = await mkFolder(uniq('nf2'));
    const n = await mkNote(f1.id, 3);
    expect(n).toMatchObject({ folderId: f1.id, position: 3 });

    const moved = await h.api('PATCH', `/notes/${n.id}`, { folderId: f2.id });
    expect(noteSchema.parse(moved.json()).folderId).toBe(f2.id);

    const detach = await h.api('PATCH', `/notes/${n.id}`, { folderId: null });
    expect(noteSchema.parse(detach.json()).folderId).toBeNull();

    const bad = await h.api('PATCH', `/notes/${n.id}`, {
      folderId: '00000000-0000-4000-8000-000000000000',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('invalid_folder');
  });

  it('GET /notes?folderId filtra só as notas da pasta', async () => {
    const f = await mkFolder(uniq('flt'));
    const inside = await mkNote(f.id);
    await mkNote(null);
    const res = await h.api('GET', `/notes?folderId=${f.id}`);
    expect(res.json().items.map((n: { id: string }) => n.id)).toEqual([inside.id]);
  });
});

describe('cor da pasta', () => {
  it('cria com cor, troca, limpa e preserva ao renomear', async () => {
    const res = await h.api('POST', '/folders', { name: uniq('cor'), color: '#0E7C86' });
    expect(res.statusCode).toBe(201);
    const f = folderSchema.parse(res.json());
    folderIds.add(f.id);
    expect(f.color).toBe('#0E7C86');

    const renamed = await h.api('PATCH', `/folders/${f.id}`, { name: 'Outro' });
    expect(folderSchema.parse(renamed.json()).color).toBe('#0E7C86');

    const changed = await h.api('PATCH', `/folders/${f.id}`, { color: '#c23b3b' });
    expect(folderSchema.parse(changed.json()).color).toBe('#c23b3b');

    const cleared = await h.api('PATCH', `/folders/${f.id}`, { color: null });
    expect(folderSchema.parse(cleared.json()).color).toBeNull();
  });

  it('sem cor por padrão; rejeita formatos inválidos', async () => {
    const f = await mkFolder(uniq('semcor'));
    expect(f.color).toBeNull();
    for (const color of ['red', '#fff', '#GGGGGG', '0E7C86', '#0E7C86; x']) {
      const res = await h.api('PATCH', `/folders/${f.id}`, { color });
      expect(res.statusCode, color).toBe(400);
    }
  });
});

describe('ícone da pasta', () => {
  it('cria com ícone, troca, limpa e preserva ao renomear', async () => {
    const res = await h.api('POST', '/folders', { name: uniq('ico'), icon: '📚' });
    expect(res.statusCode).toBe(201);
    const f = folderSchema.parse(res.json());
    folderIds.add(f.id);
    expect(f.icon).toBe('📚');
    const renamed = await h.api('PATCH', `/folders/${f.id}`, { name: 'Outro' });
    expect(folderSchema.parse(renamed.json()).icon).toBe('📚');
    expect(folderSchema.parse((await h.api('PATCH', `/folders/${f.id}`, { icon: '☁️' })).json()).icon).toBe('☁️');
    expect(folderSchema.parse((await h.api('PATCH', `/folders/${f.id}`, { icon: null })).json()).icon).toBeNull();
  });

  it('rejeita ícone com marcação, vazio ou longo demais', async () => {
    const f = await mkFolder(uniq('ico2'));
    expect(f.icon).toBeNull();
    for (const icon of ['<script>', '<img src=x>', 'a&b', '', 'x'.repeat(17), 'a"b']) {
      expect((await h.api('PATCH', `/folders/${f.id}`, { icon })).statusCode, icon).toBe(400);
    }
  });
});

