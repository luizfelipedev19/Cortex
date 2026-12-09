import { Link } from 'react-router';
import { ArrowLeft, ChevronRight, FilePlus2, FileText, FolderPlus, List, Pencil, Trash2, Upload } from 'lucide-react';
import type { Folder, NoteSummary } from '@cortex/shared';
import { ancestorsOf, folderStats } from '../lib/docsTree';
import { EmptyState } from './EmptyState';

interface Props {
  folders: Folder[];
  notes: NoteSummary[];
  /** Pasta aberta; null = a biblioteca (raiz). */
  current: Folder | null;
  onOpen: (folderId: string | null) => void;
  onAddFolder: (parent: Folder | null) => void;
  onEdit: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const byPosition = (a: Folder, b: Folder) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR', { numeric: true });

function FolderCard({ folder, stats, onOpen }: { folder: Folder; stats: { notes: number; subfolders: number }; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="folder-card"
      style={folder.color ? { ['--fc' as string]: folder.color } : undefined}
      onClick={onOpen}
    >
      <span className="folder-card-tile" aria-hidden="true">
        {folder.icon ?? '📁'}
      </span>
      <span className="folder-card-name">{folder.name}</span>
      <span className="folder-card-meta">
        {plural(stats.notes, 'página', 'páginas')}
        {stats.subfolders > 0 && ` · ${plural(stats.subfolders, 'subpasta', 'subpastas')}`}
      </span>
      <ChevronRight className="folder-card-go" size={18} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

function PageCard({ note }: { note: NoteSummary }) {
  return (
    <Link to={`/docs/${note.id}`} className="page-card">
      <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
      <span>{note.title}</span>
    </Link>
  );
}

/** Biblioteca: as pastas como cartões grandes (cor, ícone e contagem) e as páginas de cada uma. */
export function DocsLibrary({ folders, notes, current, onOpen, onAddFolder, onEdit, onDelete }: Props) {
  const stats = folderStats(folders, notes);
  const children = folders.filter((f) => (f.parentId ?? null) === (current?.id ?? null)).sort(byPosition);
  const pages = notes
    .filter((n) => (n.folderId ?? null) === (current?.id ?? null))
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'pt-BR', { numeric: true }));
  const trail = current ? ancestorsOf(folders, current.id).reverse() : [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const total = stats.get(current?.id ?? '')?.notes ?? notes.length;

  return (
    <div className="docs-library">
      {current && (
        <button type="button" className="docs-close" onClick={() => onOpen(current.parentId ?? null)}>
          <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" /> Fechar pasta
        </button>
      )}
      <nav className="docs-crumbs" aria-label="Caminho">
        <button type="button" onClick={() => onOpen(null)} aria-current={current ? undefined : 'page'}>
          Biblioteca
        </button>
        {trail.map((id) => {
          const f = byId.get(id);
          if (!f) return null;
          return (
            <span key={id} className="crumb">
              <ChevronRight size={14} aria-hidden="true" />
              <button type="button" onClick={() => onOpen(id)} aria-current={id === current?.id ? 'page' : undefined}>
                {f.name}
              </button>
            </span>
          );
        })}
      </nav>

      <header className="docs-lib-head" style={current?.color ? { ['--fc' as string]: current.color } : undefined}>
        {current && (
          <span className="docs-lib-tile" aria-hidden="true">
            {current.icon ?? '📁'}
          </span>
        )}
        <div className="docs-lib-title">
          <h1>{current ? current.name : 'Sua biblioteca'}</h1>
          <p className="muted">
            {current
              ? `${plural(total, 'página', 'páginas')} nesta pasta${children.length ? ` e nas subpastas` : ''}`
              : `${plural(folders.length, 'pasta', 'pastas')} e ${plural(notes.length, 'página', 'páginas')}`}
          </p>
        </div>
        <div className="docs-lib-actions">
          <button type="button" onClick={() => onAddFolder(current)}>
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" /> {current ? 'Nova subpasta' : 'Nova pasta'}
          </button>
          <Link to="/docs/import" className="button">
            <Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Importar
          </Link>
          <Link to={current ? `/notes?folderId=${current.id}` : '/notes'} className="button">
            <List size={16} strokeWidth={1.75} aria-hidden="true" /> Ver em lista
          </Link>
          <Link to={current ? `/notes/new?folder=${current.id}` : '/notes/new'} className="button primary">
            <FilePlus2 size={16} strokeWidth={1.75} aria-hidden="true" /> Nova página
          </Link>
          {current && (
            <>
              <button type="button" aria-label={`Editar ${current.name}`} onClick={() => onEdit(current)}>
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Excluir ${current.name}`} onClick={() => onDelete(current)}>
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </header>

      {children.length > 0 && (
        <section aria-label="Pastas">
          <div className="folder-grid">
            {children.map((f) => (
              <FolderCard key={f.id} folder={f} stats={stats.get(f.id) ?? { notes: 0, subfolders: 0 }} onOpen={() => onOpen(f.id)} />
            ))}
          </div>
        </section>
      )}

      {pages.length > 0 && (
        <section className="stack" aria-label="Páginas">
          <h2>{current ? 'Páginas desta pasta' : 'Páginas soltas'}</h2>
          <div className="page-grid">
            {pages.map((n) => (
              <PageCard key={n.id} note={n} />
            ))}
          </div>
        </section>
      )}

      {children.length === 0 && pages.length === 0 && (
        <EmptyState
          title={current ? 'Esta pasta está vazia' : 'Sua biblioteca está vazia'}
          mood="sleepy"
          actions={
            <>
              <Link to={current ? `/notes/new?folder=${current.id}` : '/notes/new'} className="button primary">
                Nova página
              </Link>
              <button type="button" onClick={() => onAddFolder(current)}>
                {current ? 'Nova subpasta' : 'Nova pasta'}
              </button>
              <Link to="/docs/import" className="button">
                <Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Importar Word ou PDF
              </Link>
            </>
          }
        >
          Organize suas anotações em pastas com cor e ícone e encontre tudo com um clique.
        </EmptyState>
      )}
    </div>
  );
}
