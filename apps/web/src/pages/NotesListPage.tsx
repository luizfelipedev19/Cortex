import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listNotes } from '../api/notes';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { Loading } from '../components/Loading';
import { EmptyState } from '../components/EmptyState';

const PAGE_SIZE = 24;
const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function NotesListPage() {
  const [params, setParams] = useSearchParams();
  const trackId = params.get('trackId') ?? '';
  const topicId = params.get('topicId') ?? '';
  const tag = params.get('tag') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  }

  const tracks = useLoad(listTracks, []);
  const topics = useLoad(
    (s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })),
    [trackId],
  );
  const rows = useMemo(() => flattenTopics(topics.data?.items ?? []), [topics.data]);

  const notes = useLoad(
    (s) =>
      listNotes(
        {
          page,
          pageSize: PAGE_SIZE,
          trackId: trackId || undefined,
          topicId: topicId || undefined,
          tag: tag || undefined,
        },
        s,
      ),
    [page, trackId, topicId, tag],
  );

  const totalPages = notes.data
    ? Math.max(1, Math.ceil(notes.data.total / notes.data.pageSize))
    : 1;

  return (
    <div className="page page-wide">
      <div className="page-head">
        <h1>Notas</h1>
        <Link to="/notes/new" className="button primary">
          Nova nota
        </Link>
      </div>

      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <div>
          <label htmlFor="f-track">Trilha</label>
          <select
            id="f-track"
            value={trackId}
            onChange={(e) => update({ trackId: e.target.value, topicId: '' })}
          >
            <option value="">Todas</option>
            {tracks.data?.items.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-topic">Tema</label>
          <select
            id="f-topic"
            value={topicId}
            disabled={!trackId}
            onChange={(e) => update({ topicId: e.target.value })}
          >
            <option value="">Todos</option>
            {rows.map((r) => (
              <option key={r.topic.id} value={r.topic.id}>
                {'— '.repeat(r.depth)}
                {r.topic.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-tag">Tag</label>
          <input
            id="f-tag"
            key={tag}
            defaultValue={tag}
            maxLength={64}
            onBlur={(e) => {
              const v = e.target.value.trim().toLowerCase();
              if (v !== tag) update({ tag: v });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </div>
      </form>

      {notes.loading && !notes.data && (
        <Loading />
      )}
      {notes.error !== null && (
        <p className="error" role="alert">
          {errorText(notes.error)}
        </p>
      )}
      {notes.data && notes.data.items.length === 0 && (
        <EmptyState
          title="Nenhuma nota por aqui"
          actions={
            <Link to="/notes/new" className="button primary">
              Escrever uma nota
            </Link>
          }
        >
          Anote o que você está estudando. Dá até para importar um Word ou PDF inteiro.
        </EmptyState>
      )}
      {notes.data && notes.data.items.length > 0 && (
        <ul className="list notes" aria-busy={notes.loading}>
          {notes.data.items.map((n) => (
            <li key={n.id}>
              <Link to={`/notes/${n.id}`} className="note-link">
                <strong>{n.title}</strong>
                <span className="muted">{fmt.format(new Date(n.updatedAt))}</span>
                {n.tags.length > 0 && (
                  <span className="chips">
                    {n.tags.map((t) => (
                      <span key={t} className="chip">
                        {t}
                      </span>
                    ))}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {notes.data && totalPages > 1 && (
        <nav className="pager" aria-label="Paginação">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => update({ page: String(page - 1) })}
          >
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => update({ page: String(page + 1) })}
          >
            Próxima
          </button>
        </nav>
      )}
    </div>
  );
}
