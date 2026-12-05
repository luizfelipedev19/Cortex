import { z } from 'zod';

const nameSchema = z.string().trim().min(1).max(120);
/** Cor em hexadecimal (#RRGGBB); null = sem cor. */
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const folderSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  name: z.string(),
  position: z.number().int(),
  color: colorSchema.nullable(),
});

export const foldersResponseSchema = z.object({ items: z.array(folderSchema) });

export const createFolderSchema = z.object({
  name: nameSchema,
  parentId: z.uuid().nullable().optional(),
  color: colorSchema.nullable().optional(),
});

export const updateFolderSchema = z.object({
  name: nameSchema.optional(),
  parentId: z.uuid().nullable().optional(),
  position: z.number().int().min(0).max(100_000).optional(),
  color: colorSchema.nullable().optional(),
});

/** Profundidade máxima da árvore (raiz = 1); evita árvores ilegíveis e recursão longa. */
export const MAX_FOLDER_DEPTH = 6;

export type Folder = z.infer<typeof folderSchema>;
export type CreateFolder = z.infer<typeof createFolderSchema>;
export type UpdateFolder = z.infer<typeof updateFolderSchema>;
