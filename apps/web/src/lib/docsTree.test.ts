import { describe, expect, it } from 'vitest';
import type { Folder, NoteSummary } from '@cortex/shared';
import { ancestorsOf, buildTree, extractHeadings, folderOptions } from './docsTree';

const folder = (id: string, name: string, parentId: string | null = null, position = 0): Folder => ({
  id,
  name,
  parentId,
  position,
  color: null,
});
const note = (id: string, title: string, folderId: string | null = null, position = 0): NoteSummary => ({
  id,
  title,
  folderId,
  position,
  updatedAt: '2026-01-01T00:00:00.000Z',
  topicIds: [],
  tags: [],
});

describe('buildTree', () => {
  it('pastas antes das notas; ordena por posição e depois por nome natural', () => {
    const tree = buildTree(
      [folder('b', 'Docker', null, 1), folder('a', 'AWS', null, 0)],
      [note('n2', 'Cap 10'), note('n1', 'Cap 2'), note('n0', 'Intro', null, -1)],
    );
    expect(
      tree.map((n) => (n.kind === 'folder' ? `F:${n.folder.name}` : `N:${n.note.title}`)),
    ).toEqual(['F:AWS', 'F:Docker', 'N:Intro', 'N:Cap 2', 'N:Cap 10']);
  });

  it('aninha subpastas e notas; pai desconhecido cai na raiz', () => {
    const tree = buildTree(
      [folder('a', 'A'), folder('b', 'B', 'a'), folder('o', 'Órfã', 'zzz')],
      [note('n', 'dentro', 'b')],
    );
    expect(tree).toHaveLength(2);
    const a = tree[0]!;
    expect(a.kind === 'folder' && a.children[0]!.kind === 'folder').toBe(true);
  });

  it('não entra em loop com ciclo nos dados', () => {
    const tree = buildTree([folder('a', 'A', 'b'), folder('b', 'B', 'a')], []);
    expect(tree).toEqual([]);
  });
});

describe('ancestorsOf', () => {
  it('devolve o caminho da pasta até a raiz', () => {
    const fs = [folder('a', 'A'), folder('b', 'B', 'a'), folder('c', 'C', 'b')];
    expect(ancestorsOf(fs, 'c')).toEqual(['c', 'b', 'a']);
    expect(ancestorsOf(fs, null)).toEqual([]);
  });
});

describe('folderOptions', () => {
  it('recua pela profundidade', () => {
    const opts = folderOptions([folder('a', 'A'), folder('b', 'B', 'a')]);
    expect(opts.map((o) => o.label)).toEqual(['A', ' B']);
  });
});

describe('extractHeadings', () => {
  it('pega ## e ### e ignora código e # de nível 1', () => {
    const md = '# T\n## Um\ntexto\n```\n## falso\n```\n### **Dois** [x](y)\n#### fora';
    expect(extractHeadings(md)).toEqual([
      { level: 2, text: 'Um' },
      { level: 3, text: 'Dois x' },
    ]);
  });
});
