import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  ChevronRight,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Folder, NoteSummary } from '@cortex/shared';
import { createFolder, deleteFolder, listAllNotes, listFolders, updateFolder } from '../api/folders';
import { getNote } from '../api/notes';
import { DocsLibrary } from '../components/DocsLibrary';
import { FolderDialog } from '../components/FolderDialog';
import type { FolderFormValue } from '../components/FolderDialog';
import { useTextSelection } from '../hooks/useTextSelection';
import { AiNoteTools } from '../components/AiNoteTools';
import { NoteCardsAuto } from '../components/NoteCardsAuto';
import { PinButton } from '../components/PinButton';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { errorText, useLoad } from '../hooks/useLoad';
import { highlightIn } from '../lib/highlight';
import { ancestorsOf, buildTree, extractHeadings } from '../lib/docsTree';
import type { TreeNode } from '../lib/docsTree';
import { Loading } from '../components/Loading';

const STORE_KEY = 'cortex.docs.open';

function loadOpen(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveOpen(open: Set<string>) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify([...open]));
  } catch {
    /* sem armazenamento: o estado só não persiste */
  }
}

interface TreeProps {
  nodes: TreeNode[];
  depth: number;
  open: Set<string>;
  activeId: string;
  onToggle: (id: string) => void;
  onOpenFolder: (id: string) => void;
  onAddFolder: (parent: Folder) => void;
  onEdit: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
}

function Tree({ nodes, depth, open, activeId, ...actions }: TreeProps) {
  const indent = { paddingInlineStart: `${0.5 + depth * 0.9}rem` };
  return (
    <ul className="docs-list">
      {nodes.map((n) => {
        if (n.kind === 'note') {
          return (
            <li key={n.note.id}>
              <Link
                to={`/docs/${n.note.id}`}
                className="docs-item docs-note"
                style={indent}
                aria-current={n.note.id === activeId ? 'page' : undefined}
              >
                <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{n.note.title}</span>
              </Link>
            </li>
          );
        }
        const { folder } = n;
        const isOpen = open.has(folder.id);
        return (
          <li key={folder.id}>
            <div className="docs-row">
              <button
                type="button"
                className="docs-item docs-folder"
                style={indent}
                aria-expanded={isOpen}
                onClick={() => {
                  actions.onToggle(folder.id);
                  actions.onOpenFolder(folder.id);
                }}
              >
                <span className="docs-folder-tile" aria-hidden="true" style={folder.color ? { ['--fc' as string]: folder.color } : undefined}>
                  {folder.icon ?? <FolderIcon size={18} strokeWidth={1.75} />}
                </span>
                <span className="docs-folder-name">{folder.name}</span>
                <ChevronRight className="docs-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <span className="docs-tools">
                <button type="button" aria-label={`Nova subpasta em ${folder.name}`} onClick={() => actions.onAddFolder(folder)}>
                  <FolderPlus size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <Link to={`/notes/new?folder=${folder.id}`} aria-label={`Nova nota em ${folder.name}`}>
                  <FilePlus2 size={15} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <button type="button" aria-label={`Editar ${folder.name} (nome e cor)`} onClick={() => actions.onEdit(folder)}>
                  <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button type="button" aria-label={`Excluir ${folder.name}`} onClick={() => actions.onDelete(folder)}>
                  <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </span>
            </div>
            {isOpen && (
              <Tree nodes={n.children} depth={depth + 1} open={open} activeId={activeId} {...actions} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' });

function DocContent({ id }: { id: string }) {
  const { data: note, error, loading } = useLoad((s) => getNote(id, s), [id]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headings = useMemo(() => (note ? extractHeadings(note.bodyMd) : []), [note]);
  const selection = useTextSelection(bodyRef);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const term = params.get('q') ?? '';

  // O Markdown carrega sob demanda: espera o texto aparecer, marca os trechos e leva até o primeiro.
  useEffect(() => {
    const root = bodyRef.current;
    if (!root || !note || term.trim().length < 2) return;
    const run = () => {
      // Enquanto só há o texto provisório do carregamento, não há o que marcar: segue esperando.
      const first = highlightIn(root, term);
      first?.scrollIntoView({ block: 'center' });
      return first !== null;
    };
    if (run()) return;
    const obs = new MutationObserver(() => {
      if (run()) obs.disconnect();
    });
    obs.observe(root, { childList: true, subtree: true });
    const stop = window.setTimeout(() => obs.disconnect(), 5000);
    return () => {
      obs.disconnect();
      window.clearTimeout(stop);
    };
  }, [note, term]);

  function jumpTo(text: string, index: number) {
    const all = [...(bodyRef.current?.querySelectorAll('h2, h3') ?? [])].filter(
      (h) => h.textContent?.trim() === text,
    );
    // Títulos repetidos: o índice conta quantas vezes o mesmo texto já apareceu antes.
    const nth = headings.slice(0, index).filter((h) => h.text === text).length;
    all[nth]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (loading && !note) {
    return (
      <Loading />
    );
  }
  if (error !== null || !note) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  return (
    <div className="docs-article">
      <article className="docs-main">
        <header className="docs-head">
          <h1>{note.title}</h1>
          <span className="docs-lib-actions">
            <PinButton noteId={note.id} pinned={note.pinned} />
            <Link to={`/notes/${note.id}/edit`} className="button">
              Editar
            </Link>
          </span>
        </header>
        <p className="muted">Atualizada em {fmt.format(new Date(note.updatedAt))}</p>
        <div className="docs-selection-bar" aria-live="polite">
          <span className="muted">
            {selection ? 'Trecho selecionado:' : 'Selecione um trecho do texto para transformar em estudo.'}
          </span>
          <button
            type="button"
            disabled={!selection}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              void navigate('/cards/new', { state: { frontMd: selection, noteId: note.id, topicId: note.topicIds[0] } })
            }
          >
            Criar card
          </button>
          <button
            type="button"
            disabled={!selection}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              void navigate('/questions/new', { state: { statementMd: selection, noteId: note.id, topicId: note.topicIds[0] } })
            }
          >
            Criar questão
          </button>
        </div>
        <div ref={bodyRef} className="docs-body">
          {note.bodyMd.trim() ? (
            <LazyMarkdown source={note.bodyMd} />
          ) : (
            <p className="muted">Página sem conteúdo.</p>
          )}
        </div>
        <NoteCardsAuto noteId={note.id} topicId={note.topicIds[0]} bodyMd={note.bodyMd} />
        <AiNoteTools noteId={note.id} topicId={note.topicIds[0]} />
      </article>
      {headings.length > 1 && (
        <nav className="docs-toc" aria-label="Nesta página">
          <p>Nesta página</p>
          <ul>
            {headings.map((h, i) => (
              <li key={i} data-level={h.level}>
                <button type="button" onClick={() => jumpTo(h.text, i)}>
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

export function DocsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const foldersQ = useLoad((s) => listFolders(s), []);
  const notesQ = useLoad((s) => listAllNotes(s), []);
  const [open, setOpen] = useState<Set<string>>(loadOpen);
  const [actionError, setActionError] = useState<string | null>(null);

  const folders = foldersQ.data;
  const notes = notesQ.data;
  const tree = useMemo(() => (folders && notes ? buildTree(folders, notes) : []), [folders, notes]);
  const currentFolder = folders?.find((f) => f.id === params.get('pasta')) ?? null;
  const openFolder = useCallback(
    (fid: string | null) => {
      setParams(fid ? { pasta: fid } : {});
      if (id) navigate(fid ? `/docs?pasta=${fid}` : '/docs');
    },
    [id, navigate, setParams],
  );
  const active: NoteSummary | undefined = notes?.find((n) => n.id === id);

  // Abre o caminho até a página atual (ex.: ao chegar por link ou depois de importar).
  useEffect(() => {
    if (!folders || !active?.folderId) return;
    const path = ancestorsOf(folders, active.folderId);
    setOpen((prev) => {
      if (path.every((p) => prev.has(p))) return prev;
      const next = new Set([...prev, ...path]);
      saveOpen(next);
      return next;
    });
  }, [folders, active?.folderId]);

  const toggle = useCallback((fid: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(fid)) next.add(fid);
      saveOpen(next);
      return next;
    });
  }, []);

  const reloadAll = () => {
    foldersQ.reload();
    notesQ.reload();
  };

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
      reloadAll();
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  const [dialog, setDialog] = useState<
    { mode: 'create'; parent: Folder | null } | { mode: 'edit'; folder: Folder } | null
  >(null);
  const addFolder = (parent: Folder | null) => setDialog({ mode: 'create', parent });
  const editFolder = (folder: Folder) => setDialog({ mode: 'edit', folder });

  function submitDialog(value: FolderFormValue) {
    const d = dialog;
    setDialog(null);
    if (!d) return;
    if (d.mode === 'edit') {
      void run(() => updateFolder(d.folder.id, value));
      return;
    }
    void run(async () => {
      await createFolder({ ...value, parentId: d.parent?.id ?? null });
      if (d.parent) {
        const parentId = d.parent.id;
        setOpen((prev) => {
          const next = new Set(prev).add(parentId);
          saveOpen(next);
          return next;
        });
      }
    });
  }
  const remove = (f: Folder) => {
    if (!window.confirm(`Excluir a pasta "${f.name}"? Ela precisa estar vazia.`)) return;
    void run(() => deleteFolder(f.id));
  };

  const loading = (foldersQ.loading && !folders) || (notesQ.loading && !notes);
  const loadError = foldersQ.error ?? notesQ.error;
  const status = (
    <>
      {actionError && (
          <p className="error" role="alert">
            {actionError}
          </p>
        )}
        {loading && <Loading />}
        {loadError !== null && (
          <p className="error" role="alert">
            {errorText(loadError)} <button onClick={reloadAll}>Tentar de novo</button>
          </p>
        )}
    </>
  );

  return (
    <div className={id ? 'docs' : 'docs docs-library-mode'}>
      {dialog && (
        <FolderDialog
          key={dialog.mode === 'edit' ? dialog.folder.id : 'new'}
          title={
            dialog.mode === 'edit'
              ? 'Editar pasta'
              : dialog.parent
                ? `Nova pasta em “${dialog.parent.name}”`
                : 'Nova pasta'
          }
          initial={
            dialog.mode === 'edit'
              ? { name: dialog.folder.name, color: dialog.folder.color, icon: dialog.folder.icon }
              : { name: '', color: dialog.parent?.color ?? null, icon: null }
          }
          submitLabel={dialog.mode === 'edit' ? 'Salvar' : 'Criar pasta'}
          onSubmit={submitDialog}
          onClose={() => setDialog(null)}
        />
      )}
      {id && (
      <aside className="docs-side" aria-label="Documentação">
        <div className="docs-actions">
          <button type="button" onClick={() => addFolder(null)}>
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Nova pasta
          </button>
          <Link to="/docs/import" className="button">
            <Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Importar
          </Link>
        </div>
        {actionError && (
          <p className="error" role="alert">
            {actionError}
          </p>
        )}
        {loading && (
          <Loading />
        )}
        {loadError !== null && (
          <p className="error" role="alert">
            {errorText(loadError)} <button onClick={reloadAll}>Tentar de novo</button>
          </p>
        )}
        {tree.length > 0 && (
          <nav aria-label="Árvore de páginas">
            <Tree
              nodes={tree}
              depth={0}
              open={open}
              activeId={id}
              onToggle={toggle}
              onOpenFolder={openFolder}
              onAddFolder={addFolder}
              onEdit={editFolder}
              onDelete={remove}
            />
          </nav>
        )}
      </aside>
      )}

      <section className="docs-content">
        {id ? (
          <DocContent key={id} id={id} />
        ) : (
          <>
            {status}
            {folders && notes && (
            <DocsLibrary
              folders={folders}
              notes={notes}
              current={currentFolder}
              onOpen={openFolder}
              onAddFolder={addFolder}
              onEdit={editFolder}
              onDelete={remove}
            />
            )}
          </>
        )}
      </section>
    </div>
  );
}
