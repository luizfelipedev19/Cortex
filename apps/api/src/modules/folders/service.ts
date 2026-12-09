import { MAX_FOLDER_DEPTH } from '@cortex/shared';
import type { CreateFolder, Folder, UpdateFolder } from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { currentUserId } from '../../lib/tenant.js';

type Row = {
  id: string;
  parentId: string | null;
  name: string;
  position: number;
  color: string | null;
  icon: string | null;
};

const toFolder = (f: Row): Folder => ({
  id: f.id,
  parentId: f.parentId,
  name: f.name,
  position: f.position,
  color: f.color,
  icon: f.icon,
});

const select = { id: true, parentId: true, name: true, position: true, color: true, icon: true } as const;

/** Profundidade da pasta (raiz = 1) e se `ancestorId` está entre seus ancestrais (ou é ela). */
function walk(all: Row[], id: string, ancestorId?: string) {
  const byId = new Map(all.map((f) => [f.id, f]));
  let depth = 0;
  let hit = false;
  let cur = byId.get(id);
  // O teto de iterações protege contra ciclos que já existam no banco.
  while (cur && depth <= MAX_FOLDER_DEPTH + 1) {
    depth++;
    if (cur.id === ancestorId) hit = true;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return { depth, hit };
}

/** Altura da subárvore (a própria pasta = 1). */
function height(all: Row[], id: string, guard = 0): number {
  if (guard > MAX_FOLDER_DEPTH + 1) return guard;
  const kids = all.filter((f) => f.parentId === id);
  return 1 + Math.max(0, ...kids.map((k) => height(all, k.id, guard + 1)));
}

export function createFoldersService(prisma: PrismaClient) {
  const loadAll = () =>
    prisma.folder.findMany({ select, orderBy: [{ position: 'asc' }, { name: 'asc' }] });

  return {
    async list(): Promise<Folder[]> {
      return (await loadAll()).map(toFolder);
    },

    async create(input: CreateFolder): Promise<Folder> {
      const parentId = input.parentId ?? null;
      if (parentId) {
        const all = await loadAll();
        if (!all.some((f) => f.id === parentId)) throw new AppError(400, 'invalid_folder');
        if (walk(all, parentId).depth >= MAX_FOLDER_DEPTH) {
          throw new AppError(400, 'folder_too_deep');
        }
      }
      const last = await prisma.folder.aggregate({ where: { parentId }, _max: { position: true } });
      const created = await prisma.folder.create({
        data: {
          userId: currentUserId(),
          name: input.name,
          parentId,
          color: input.color ?? null,
          icon: input.icon ?? null,
          position: (last._max.position ?? -1) + 1,
        },
        select,
      });
      return toFolder(created);
    },

    async update(id: string, input: UpdateFolder): Promise<Folder> {
      const all = await loadAll();
      if (!all.some((f) => f.id === id)) throw notFound();
      const parentId = input.parentId;
      if (parentId) {
        if (!all.some((f) => f.id === parentId)) throw new AppError(400, 'invalid_folder');
        // Mover para si mesma ou para um descendente criaria um ciclo.
        if (walk(all, parentId, id).hit) throw new AppError(400, 'folder_cycle');
        if (walk(all, parentId).depth + height(all, id) > MAX_FOLDER_DEPTH) {
          throw new AppError(400, 'folder_too_deep');
        }
      }
      const updated = await prisma.folder.update({
        where: { id },
        data: {
          name: input.name,
          parentId: input.parentId,
          position: input.position,
          color: input.color,
          icon: input.icon,
        },
        select,
      });
      return toFolder(updated);
    },

    /** Só remove pastas vazias: apagar em cascata levaria anotações junto sem aviso. */
    async remove(id: string): Promise<void> {
      const [subfolders, notes, exists] = await Promise.all([
        prisma.folder.count({ where: { parentId: id } }),
        prisma.note.count({ where: { folderId: id, deletedAt: null } }),
        prisma.folder.count({ where: { id } }),
      ]);
      if (!exists) throw notFound();
      if (subfolders > 0 || notes > 0) throw new AppError(409, 'folder_not_empty');
      // Notas na lixeira (soft delete) ainda apontam para a pasta: soltam-se para não bloquear a FK.
      await prisma.$transaction([
        prisma.note.updateMany({ where: { folderId: id }, data: { folderId: null } }),
        prisma.folder.delete({ where: { id } }),
      ]);
    },
  };
}
