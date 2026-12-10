import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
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

  return (
    <div className="page">
      <div className="page-head">
        <h1>Cards</h1>
        <div className="docs-lib-actions">
          <Link to="/cards/import" className="button">
            Importar do Anki
          </Link>
          <Link to="/cards/new" className="button primary">
            Novo card
          </Link>
        </div>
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
        <div>
          <label htmlFor="f-type">Tipo</label>
          <select id="f-type" value={type} onChange={(e) => update({ type: e.target.value })}>
            <option value="">Todos</option>
            {(Object.keys(TYPE_LABEL) as CardType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-state">Estado</label>
          <select id="f-state" value={state} onChange={(e) => update({ state: e.target.value })}>
            <option value="">Todos</option>
            {(Object.keys(STATE_LABEL) as CardState[]).map((s) => (
              <option key={s} value={s}>
                {STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </form>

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
        <ul className="list" aria-busy={cards.loading}>
          {cards.data.items.map((c) => {
            const st = cardState(c);
            const due = nextDue(c);
            const busy = busyId === c.id;
            return (
              <li key={c.id} className="panel stack">
                <Link to={`/cards/${c.id}/edit`} className="card-preview">
                  {c.preview || '(sem texto)'}
                </Link>
                <div className="chips">
                  <span className="chip">{TYPE_LABEL[c.type]}</span>
                  <span className="chip chip-topic">{STATE_LABEL[st]}</span>
                  {c.tags.map((t) => (
                    <span key={t} className="chip">
                      {t}
                    </span>
                  ))}
                </div>
                <p className="muted">
                  Próxima revisão: {due ? fmt.format(new Date(due)) : '—'}
                </p>
                <div className="row">
                  <Link to={`/cards/${c.id}/edit`} className="button">
                    Editar
                  </Link>
                  <Link to={`/cards/${c.id}/edit#historico`} className="button">
                    Histórico
                  </Link>
                  {st !== 'archived' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(c, st === 'suspended' ? 'unsuspend' : 'suspend')}
                    >
                      {st === 'suspended' ? 'Reativar' : 'Suspender'}
                    </button>
                  )}
                  {st !== 'suspended' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(c, st === 'archived' ? 'unarchive' : 'archive')}
                    >
                      {st === 'archived' ? 'Desarquivar' : 'Arquivar'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Redefinir este card? O progresso volta a zero (o histórico é mantido).'))
                        void act(c, 'reset');
                    }}
                  >
                    Redefinir
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Excluir este card?'))
                        void run(c.id, () => deleteCard(c.id));
                    }}
                  >
                    Excluir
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
