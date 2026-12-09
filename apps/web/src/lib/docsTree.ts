import type { Folder, NoteSummary } from '@cortex/shared';

export type TreeNode =
  | { kind: 'folder'; folder: Folder; children: TreeNode[] }
  | { kind: 'note'; note: NoteSummary };

const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });

/** Árvore de pastas e notas: em cada nível, pastas primeiro; ambas por posição e depois por nome. */
export function buildTree(folders: Folder[], notes: NoteSummary[]): TreeNode[] {
  const ids = new Set(folders.map((f) => f.id));
  // Pai desconhecido (ex.: dados parciais) cai na raiz em vez de sumir.
  const parentOf = (f: Folder) => (f.parentId && ids.has(f.parentId) ? f.parentId : null);
  const noteParent = (n: NoteSummary) => (n.folderId && ids.has(n.folderId) ? n.folderId : null);

  const build = (parentId: string | null, seen: Set<string>): TreeNode[] => {
    const subs = folders
      .filter((f) => parentOf(f) === parentId && !seen.has(f.id))
      .sort((a, b) => a.position - b.position || byName(a.name, b.name))
      .map<TreeNode>((folder) => ({
        kind: 'folder',
        folder,
        children: build(folder.id, new Set(seen).add(folder.id)),
      }));
    const leaves = notes
      .filter((n) => noteParent(n) === parentId)
      .sort((a, b) => a.position - b.position || byName(a.title, b.title))
      .map<TreeNode>((note) => ({ kind: 'note', note }));
    return [...subs, ...leaves];
  };
  return build(null, new Set());
}

/** Ids das pastas do caminho até `folderId` (inclusive), da mais próxima à raiz. */
export function ancestorsOf(folders: Folder[], folderId: string | null): string[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: string[] = [];
  for (let cur = folderId ? byId.get(folderId) : undefined; cur && !out.includes(cur.id); ) {
    out.push(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** Opções de seleção em ordem de árvore, com recuo pela profundidade. */
export function folderOptions(folders: Folder[]): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  const walk = (nodes: TreeNode[], depth: number) => {
    for (const n of nodes) {
      if (n.kind !== 'folder') continue;
      out.push({ id: n.folder.id, label: `${' '.repeat(depth)}${n.folder.name}` });
      walk(n.children, depth + 1);
    }
  };
  walk(buildTree(folders, []), 0);
  return out;
}

export interface Heading {
  level: 2 | 3;
  text: string;
}

/** Títulos `##` e `###` do Markdown (fora de blocos de código) para o índice da página. */
export function extractHeadings(md: string): Heading[] {
  const out: Heading[] = [];
  let fence: string | null = null;
  for (const line of md.split(/\r?\n/)) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      const mark = f[1]![0]!;
      if (fence === null) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const m = /^ {0,3}(#{2,3})[ \t]+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      const text = m[2]!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '').trim();
      if (text) out.push({ level: m[1]!.length as 2 | 3, text });
    }
  }
  return out;
}

export interface FolderStat {
  /** Páginas na pasta e em todas as subpastas. */
  notes: number;
  /** Subpastas diretas. */
  subfolders: number;
}

/** Contagens por pasta para os cartões da biblioteca. */
export function folderStats(folders: Folder[], notes: NoteSummary[]): Map<string, FolderStat> {
  const out = new Map<string, FolderStat>(folders.map((f) => [f.id, { notes: 0, subfolders: 0 }]));
  for (const f of folders) {
    const parent = f.parentId ? out.get(f.parentId) : undefined;
    if (parent) parent.subfolders++;
  }
  for (const n of notes) {
    // Cada página conta na própria pasta e em todas as de cima.
    for (const id of ancestorsOf(folders, n.folderId)) {
      const s = out.get(id);
      if (s) s.notes++;
    }
  }
  return out;
}

