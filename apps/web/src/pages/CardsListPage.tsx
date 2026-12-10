import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, ArchiveRestore, History, Pause, Pencil, Play, RotateCcw, Trash2 } from 'lucide-react';
import type { CardAction, CardState, CardSummary, CardType } from '@cortex/shared';
import { cardAction, deleteCard, listCards } from '../api/cards';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { Loading } from '../components/Loading';
import { EmptyState } from '../components/EmptyState';

const PAGE_SIZE = 20;
const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const TYPE_LABEL: Record<CardType, string> = {
  basic: 'Básico',
  cloze: 'Cloze',
  reversible: 'Reversível',
};
const STATE_LABEL: Record<CardState, string> = {
  new: 'Novo',
  review: 'Em revisão',
  suspended: 'Suspenso',
  archived: 'Arquivado',
};

/** Estado do card a partir dos itens: suspensão/arquivamento valem para todos, então basta o primeiro. */
function cardState(c: CardSummary): CardState {
  const first = c.items[0]?.state ?? 'new';
  if (first === 'suspended' || first === 'archived') return first;
  return c.items.some((i) => i.state === 'review') ? 'review' : 'new';
}

function nextDue(c: CardSummary): string | null {
  const dates = c.items.map((i) => i.nextReview).sort();
  return dates[0] ?? null;
}

export function CardsListPage() {
  const [params, setParams] = useSearchParams();
  const trackId = params.get('trackId') ?? '';
  const topicId = params.get('topicId') ?? '';
  const tag = params.get('tag') ?? '';
  const type = params.get('type') ?? '';
  const state = params.get('state') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const cards = useLoad(
    (s) =>
      listCards(
        {
          page,
          pageSize: PAGE_SIZE,
          trackId: trackId || undefined,
          topicId: topicId || undefined,
          tag: tag || undefined,
          type: (type || undefined) as CardType | undefined,
          state: (state || undefined) as CardState | undefined,
        },
        s,
      ),
    [page, trackId, topicId, tag, type, state],
  );

  const totalPages = cards.data
    ? Math.max(1, Math.ceil(cards.data.total / cards.data.pageSize))
    : 1;

  async function run(id: string, op: () => Promise<unknown>) {
    setBusyId(id);
    setActionError(null);
    try {
      await op();
      cards.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  const act = (c: CardSummary, a: CardAction) => run(c.id, () => cardAction(c.id, a));

  const extraFilters = [trackId, topicId, type].filter(Boolean).length;

  return (
    <div className="page page-wide stack">
      <header className="plan-head">
        <div>
          <h1>Meus flashcards</h1>
          <p className="muted">{cards.data ? `${cards.data.total} ${cards.data.total === 1 ? 'card' : 'cards'}${state || tag || extraFilters ? ' com esses filtros' : ''}` : ' '}</p>
        </div>
        <div className="actions">
          <Link to="/cards/import" className="button">
            Importar do Anki
          </Link>
          <Link to="/cards/new" className="button primary">
            Novo card
          </Link>
        </div>
      </header>

      <div className="toolbar">
        <div className="opts" role="group" aria-label="Estado">
          <button type="button" className="opt-btn" aria-pressed={state === ''} onClick={() => update({ state: '' })}>
            Todos
          </button>
          {(Object.keys(STATE_LABEL) as CardState[]).map((s) => (
            <button key={s} type="button" className="opt-btn" aria-pressed={state === s} onClick={() => update({ state: s })}>
              {STATE_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="toolbar-end">
          <label htmlFor="f-tag" className="sr-only">
            Tag
          </label>
          <input
            id="f-tag"
            key={tag}
            defaultValue={tag}
            maxLength={64}
            placeholder="Filtrar por tag"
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

      <details className="more-filters" open={extraFilters > 0}>
        <summary>Mais filtros{extraFilters > 0 ? ` (${extraFilters})` : ''}</summary>
        <form className="mw-fields" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
          <div>
            <label htmlFor="f-track">Trilha</label>
            <select id="f-track" value={trackId} onChange={(e) => update({ trackId: e.target.value, topicId: '' })}>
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
            <select id="f-topic" value={topicId} disabled={!trackId} onChange={(e) => update({ topicId: e.target.value })}>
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
            <label htmlFor="f-type">Tipo</label>
            <select id="f-type" value={type} onChange={(e) => update({ type: e.target.value })}>
              <option value="">Todos</option>
              {(Object.keys(TYPE_LABEL) as CardType[]).map((ty) => (
                <option key={ty} value={ty}>
                  {TYPE_LABEL[ty]}
                </option>
              ))}
            </select>
          </div>
        </form>
      </details>

      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      {cards.loading && !cards.data && (
        <Loading />
      )}
      {cards.error !== null && (
        <div className="error" role="alert">
          {errorText(cards.error)} <button onClick={cards.reload}>Tentar de novo</button>
        </div>
      )}
      {cards.data && cards.data.items.length === 0 && (
        <EmptyState
          title="Nenhum card ainda"
          actions={
            <Link to="/cards/new" className="button primary">
              Criar um card
            </Link>
          }
        >
          Flashcards fixam o que você aprende. Crie o primeiro a partir de uma anotação.
        </EmptyState>
      )}
      {cards.data && cards.data.items.length > 0 && (
        <ul className="card-grid" aria-busy={cards.loading}>
          {cards.data.items.map((c) => {
            const st = cardState(c);
            const due = nextDue(c);
            const busy = busyId === c.id;
            return (
              <li key={c.id} className="card-tile" data-state={st}>
                <div className="card-tile-top">
                  <span className="pill">{TYPE_LABEL[c.type]}</span>
                  <span className={`pill card-state card-state-${st}`}>{STATE_LABEL[st]}</span>
                </div>
                <Link to={`/cards/${c.id}/edit`} className="card-preview card-clamp">
                  {c.preview || '(sem texto)'}
                </Link>
                {c.tags.length > 0 && (
                  <div className="chips">
                    {c.tags.map((tg) => (
                      <span key={tg} className="chip">
                        {tg}
                      </span>
                    ))}
                  </div>
                )}
                <p className="muted card-due">Próxima revisão: {due ? fmt.format(new Date(due)) : '—'}</p>
                <div className="card-actions">
                  <Link to={`/cards/${c.id}/edit`} className="button sm">
                    <Pencil size={14} strokeWidth={1.75} aria-hidden="true" /> Editar
                  </Link>
                  <Link to={`/cards/${c.id}/edit#historico`} className="icon-btn" aria-label="Ver histórico" title="Histórico">
                    <History size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                  {st !== 'archived' && (
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      aria-label={st === 'suspended' ? 'Reativar' : 'Suspender'}
                      title={st === 'suspended' ? 'Reativar' : 'Suspender'}
                      onClick={() => void act(c, st === 'suspended' ? 'unsuspend' : 'suspend')}
                    >
                      {st === 'suspended' ? <Play size={16} strokeWidth={1.75} aria-hidden="true" /> : <Pause size={16} strokeWidth={1.75} aria-hidden="true" />}
                    </button>
                  )}
                  {st !== 'suspended' && (
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={busy}
                      aria-label={st === 'archived' ? 'Desarquivar' : 'Arquivar'}
                      title={st === 'archived' ? 'Desarquivar' : 'Arquivar'}
                      onClick={() => void act(c, st === 'archived' ? 'unarchive' : 'archive')}
                    >
                      {st === 'archived' ? <ArchiveRestore size={16} strokeWidth={1.75} aria-hidden="true" /> : <Archive size={16} strokeWidth={1.75} aria-hidden="true" />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    aria-label="Redefinir"
                    title="Redefinir: o progresso volta a zero"
                    onClick={() => {
                      if (window.confirm('Redefinir este card? O progresso volta a zero (o histórico é mantido).')) void act(c, 'reset');
                    }}
                  >
                    <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    disabled={busy}
                    aria-label="Excluir"
                    title="Excluir"
                    onClick={() => {
                      if (window.confirm('Excluir este card?')) void run(c.id, () => deleteCard(c.id));
                    }}
                  >
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {cards.data && totalPages > 1 && (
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
