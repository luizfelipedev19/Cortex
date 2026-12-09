import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { SearchResult } from '@cortex/shared';
import { search } from '../api/search';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 300;
const KIND_LABEL = { note: 'Nota', card: 'Card', question: 'Questão' } as const;
const TYPES = ['note', 'card', 'question'] as const;
type SearchType = 'all' | (typeof TYPES)[number];

function resultLink(kind: SearchResult['kind'], id: string, q: string): string {
  // Notas abrem no leitor, já no trecho encontrado.
  if (kind === 'note') return `/docs/${id}?q=${encodeURIComponent(q)}`;
  return kind === 'card' ? `/cards/${id}/edit` : `/questions/${id}/edit`;
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const rawType = params.get('type');
  const type: SearchType = TYPES.find((t) => t === rawType) ?? 'all';
  const trackId = params.get('trackId') ?? '';
  const topicId = params.get('topicId') ?? '';
  const tag = params.get('tag') ?? '';

  const [text, setText] = useState(params.get('q') ?? '');

  function update(changes: Record<string, string>) {
    // Forma funcional: o timer do debounce não pode aplicar sobre params antigos.
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  }

  // Debounce: só grava ?q= depois de parar de digitar.
  useEffect(() => {
    if (text.trim() === q) return;
    const t = setTimeout(() => update({ q: text.trim() }), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const tracks = useLoad(listTracks, []);
  const topics = useLoad(
    (s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })),
    [trackId],
  );
  const rows = useMemo(() => flattenTopics(topics.data?.items ?? []), [topics.data]);

  const [results, setResults] = useState<SearchResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [searched, setSearched] = useState(false);
  const valid = q.length >= 2 && q.length <= 100;
  const ctrlRef = useRef<AbortController | null>(null);

  function run(targetPage: number, signal: AbortSignal) {
    setLoading(true);
    setError(null);
    search(
      {
        q,
        type,
        trackId: trackId || undefined,
        topicId: topicId || undefined,
        tag: tag || undefined,
        page: targetPage,
        pageSize: PAGE_SIZE,
      },
      signal,
    )
      .then((r) => {
        if (signal.aborted) return;
        setResults((prev) => (targetPage === 1 ? r.items : [...prev, ...r.items]));
        setPage(r.page);
        setHasMore(r.hasMore);
        setSearched(true);
      })
      .catch((e: unknown) => {
        if (!signal.aborted) setError(e);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
  }

  useEffect(() => {
    if (!valid) {
      setResults([]);
      setHasMore(false);
      setSearched(false);
      setError(null);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    run(1, ctrl.signal);
    return () => ctrl.abort();
  }, [q, type, trackId, topicId, tag, valid]);

  function loadMore() {
    // Mesmo controller da busca: o cleanup do efeito aborta o "carregar mais" pendente.
    if (ctrlRef.current) run(page + 1, ctrlRef.current.signal);
  }

  return (
    <div className="page stack">
      <h1>Buscar</h1>
      <form className="stack" role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="search-q">Buscar em notas, cards e questões (atalho: /)</label>
        <input
          id="search-q"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          minLength={2}
          maxLength={100}
          autoFocus
          autoComplete="off"
        />
        <div className="filters">
          <div>
            <label htmlFor="s-type">Tipo</label>
            <select id="s-type" value={type} onChange={(e) => update({ type: e.target.value === 'all' ? '' : e.target.value })}>
              <option value="all">Tudo</option>
              <option value="note">Notas</option>
              <option value="card">Cards</option>
              <option value="question">Questões</option>
            </select>
          </div>
          <div>
            <label htmlFor="s-track">Trilha</label>
            <select
              id="s-track"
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
            <label htmlFor="s-topic">Tema</label>
            <select
              id="s-topic"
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
            <label htmlFor="s-tag">Tag</label>
            <input
              id="s-tag"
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
        </div>
      </form>

      {!valid && (
        <p className="muted">
          {text.trim().length === 0
            ? 'Digite ao menos 2 caracteres para buscar.'
            : text.trim().length < 2
              ? 'Digite ao menos 2 caracteres.'
              : 'Use no máximo 100 caracteres.'}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {errorText(error)}
        </p>
      )}
      {loading && results.length === 0 && (
        <p className="status" role="status">
          Buscando…
        </p>
      )}
      {valid && searched && !loading && error === null && results.length === 0 && (
        <p className="muted">Nenhum resultado para “{q}”.</p>
      )}
      {results.length > 0 && (
        <ul className="list notes" aria-busy={loading}>
          {results.map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <Link to={resultLink(r.kind, r.id, q)} className="note-link">
                <span className="chip">{KIND_LABEL[r.kind]}</span>
                <strong>{r.title}</strong>
                {/* Texto puro: o React escapa, nunca interpretar como HTML. */}
                <span className="muted">{r.snippet}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div className="actions">
          <button type="button" disabled={loading} onClick={loadMore}>
            {loading ? 'Carregando…' : 'Carregar mais'}
          </button>
        </div>
      )}
    </div>
  );
}
