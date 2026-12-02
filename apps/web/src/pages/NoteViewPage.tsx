import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { deleteNote, getNote } from '../api/notes';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { errorText, useLoad } from '../hooks/useLoad';

const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

export function NoteViewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data: note, error, loading } = useLoad((s) => getNote(id, s), [id]);
  const topicNames = useLoad(async (s) => {
    const { items } = await listTracks(s);
    const lists = await Promise.all(items.map((t) => listTopics(t.id, s)));
    return new Map(lists.flatMap((l) => l.items).map((t) => [t.id, t.name]));
  }, []);
  const previewRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    function onChange() {
      const s = window.getSelection();
      const root = previewRef.current;
      if (!s || !root || s.isCollapsed || !s.anchorNode || !root.contains(s.anchorNode)) {
        setSelection('');
        return;
      }
      setSelection(s.toString().trim());
    }
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, []);

  const topics = useMemo(
    () => note?.topicIds.map((t) => ({ id: t, name: topicNames.data?.get(t) ?? 'Tema' })) ?? [],
    [note, topicNames.data],
  );

  async function onDelete() {
    if (!note || !window.confirm(`Excluir a nota "${note.title}"?`)) return;
    try {
      await deleteNote(note.id);
      void navigate('/notes', { replace: true });
    } catch (err) {
      setActionError(errorText(err));
    }
  }

  if (loading && !note) {
    return (
      <p className="status" role="status">
        Carregando…
      </p>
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
    <article className="page stack">
      <h1>{note.title}</h1>
      <p className="muted">Atualizada em {fmt.format(new Date(note.updatedAt))}</p>
      <div className="chips">
        {topics.map((t) => (
          <span key={t.id} className="chip chip-topic">
            {t.name}
          </span>
        ))}
        {note.tags.map((t) => (
          <Link key={t} to={`/notes?tag=${encodeURIComponent(t)}`} className="chip">
            {t}
          </Link>
        ))}
      </div>
      <div className="actions">
        <Link to={`/notes/${note.id}/edit`} className="button primary">
          Editar
        </Link>
        <button
          type="button"
          disabled={!selection}
          // mousedown padrão limparia a seleção antes do clique
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            void navigate('/cards/new', {
              state: { frontMd: selection, noteId: note.id, topicId: note.topicIds[0] },
            })
          }
        >
          Criar card da seleção
        </button>
        <button
          type="button"
          disabled={!selection}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            void navigate('/questions/new', {
              state: { statementMd: selection, noteId: note.id, topicId: note.topicIds[0] },
            })
          }
        >
          Criar questão da seleção
        </button>
        <button type="button" className="danger" onClick={() => void onDelete()}>
          Excluir
        </button>
      </div>
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      <div ref={previewRef} className="panel">
        {note.bodyMd.trim() ? (
          <LazyMarkdown source={note.bodyMd} />
        ) : (
          <p className="muted">Nota sem conteúdo.</p>
        )}
      </div>
    </article>
  );
}
