import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { clozeNumbers } from '@cortex/shared';
import type { CardDetail, CardType } from '@cortex/shared';
import { createCard, getCard, listCardReviews, updateCard } from '../api/cards';
import { CardFace } from '../components/CardFace';
import { MarkdownEditor } from '../components/MarkdownEditor';
import type { TextSelection } from '../components/MarkdownEditor';
import { TagInput } from '../components/TagInput';
import { TopicPicker } from '../components/TopicPicker';
import { ApiError } from '../api/client';
import { errorText, useLoad } from '../hooks/useLoad';
import { validateNewCard } from './cardValidation';

const TYPE_LABEL: Record<CardType, string> = {
  basic: 'Básico (frente e verso)',
  cloze: 'Cloze (lacunas)',
  reversible: 'Reversível (ida e volta)',
};

const RATING_LABEL: Record<number, string> = { 1: 'Errei', 3: 'Difícil', 4: 'Bom', 5: 'Fácil' };
const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

interface NewCardState {
  frontMd?: string;
  noteId?: string;
  topicId?: string;
}

export function CardEditPage() {
  const { id } = useParams();
  const { state } = useLocation() as { state: NewCardState | null };
  const { data, error, loading } = useLoad(
    (s) => (id ? getCard(id, s) : Promise.resolve(undefined)),
    [id],
  );

  if (id && loading && !data) {
    return (
      <p className="status" role="status">
        Carregando…
      </p>
    );
  }
  if (id && error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  return <CardForm key={id ?? 'new'} card={data} initial={id ? null : state} />;
}

function CardForm({ card, initial }: { card?: CardDetail; initial: NewCardState | null }) {
  const navigate = useNavigate();
  const [type, setType] = useState<CardType>(card?.type ?? 'basic');
  const [frontMd, setFrontMd] = useState(card?.frontMd ?? initial?.frontMd ?? '');
  const [backMd, setBackMd] = useState(card?.backMd ?? '');
  const [topicId, setTopicId] = useState<string | null>(card?.topicId ?? initial?.topicId ?? null);
  const [tags, setTags] = useState<string[]>(card?.tags ?? []);
  const [sel, setSel] = useState<TextSelection>({ start: 0, end: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const noteId = card?.noteId ?? initial?.noteId ?? null;

  const isCloze = type === 'cloze';
  const hasSelection = frontMd.slice(sel.start, sel.end).trim().length > 0;
  const numbers = isCloze ? clozeNumbers(frontMd) : [];

  function hideSelection() {
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
    const chosen = frontMd.slice(sel.start, sel.end);
    setFrontMd(`${frontMd.slice(0, sel.start)}{{c${next}::${chosen}}}${frontMd.slice(sel.end)}`);
    setSel({ start: 0, end: 0 });
  }

  async function save() {
    if (saving) return;
    if (!card) {
      const invalid = validateNewCard(type, frontMd, backMd);
      if (invalid) {
        setError(errorText(new ApiError(400, invalid)));
        return;
      }
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      if (card) {
        await updateCard(card.id, { frontMd, backMd, topicId, tags });
        setSaved(true);
        setSaving(false);
      } else {
        const created = await createCard({ type, frontMd, backMd, noteId, topicId, tags });
        void navigate(`/cards/${created.id}/edit`, { replace: true });
      }
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  // Ctrl+S precisa ver o estado atual sem religar o listener a cada tecla.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save();
  }

  return (
    <div className="page stack">
      <form className="stack" onSubmit={onSubmit}>
        <h1>{card ? 'Editar card' : 'Novo card'}</h1>
        <label htmlFor="card-type">Tipo</label>
        <select
          id="card-type"
          value={type}
          disabled={!!card}
          onChange={(e) => setType(e.target.value as CardType)}
        >
          {(Object.keys(TYPE_LABEL) as CardType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        {card && <p className="muted">O tipo não pode ser alterado depois de criado.</p>}

        {noteId && (
          <p>
            Origem: <Link to={`/notes/${noteId}`}>ver nota</Link>
          </p>
        )}

        <MarkdownEditor
          id="card-front"
          label={isCloze ? 'Texto com lacunas (Markdown)' : 'Frente (Markdown)'}
          value={frontMd}
          onChange={setFrontMd}
          onSelectionChange={setSel}
        />
        {isCloze && (
          <div className="actions">
            <button type="button" disabled={!hasSelection} onClick={hideSelection}>
              Ocultar seleção
            </button>
            <p className="muted grow">
              Selecione um trecho e use o botão, ou escreva {'{{c1::resposta::dica}}'}.
            </p>
          </div>
        )}
        <MarkdownEditor
          id="card-back"
          label={isCloze ? 'Extra (opcional)' : 'Verso (Markdown)'}
          value={backMd}
          onChange={setBackMd}
        />

        {isCloze && numbers.length > 0 && (
          <section aria-label="Variantes do cloze" className="stack">
            <h2>Variantes</h2>
            {numbers.map((n) => (
              <details key={n} className="panel">
                <summary>Cartão c{n}</summary>
                <CardFace
                  type="cloze"
                  variant={`c${n}`}
                  frontMd={frontMd}
                  backMd={backMd}
                  showBack
                />
              </details>
            ))}
          </section>
        )}

        <TopicPicker
          idPrefix="card"
          value={topicId ? [topicId] : []}
          // Tema único: ao marcar outro, ele substitui o atual.
          onChange={(ids) => setTopicId(ids.find((x) => x !== topicId) ?? ids[0] ?? null)}
        />
        <TagInput id="card-tags" label="Tags" value={tags} onChange={setTags} />

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {saved && (
          <p className="success" role="status">
            Card salvo.
          </p>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar (Ctrl+S)'}
          </button>
          <button type="button" onClick={() => void navigate('/cards')}>
            Voltar para a lista
          </button>
        </div>
      </form>

      {card && <CardHistory cardId={card.id} />}
    </div>
  );
}

function CardHistory({ cardId }: { cardId: string }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad((s) => listCardReviews(cardId, page, s), [
    cardId,
    page,
  ]);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="subsection" aria-labelledby="history-title" id="historico">
      <h2 id="history-title">Histórico de revisões</h2>
      {loading && !data && (
        <p className="status" role="status">
          Carregando…
        </p>
      )}
      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)} <button onClick={reload}>Tentar de novo</button>
        </div>
      )}
      {data && data.items.length === 0 && <p className="muted">Nenhuma revisão ainda.</p>}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Variante</th>
                <th scope="col">Nota</th>
                <th scope="col">Tempo</th>
                <th scope="col">Intervalo</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r, i) => (
                <tr key={`${r.reviewedAt}-${i}`}>
                  <td>{dateFmt.format(new Date(r.reviewedAt))}</td>
                  <td>{r.variant}</td>
                  <td>{RATING_LABEL[r.rating] ?? r.rating}</td>
                  <td>{r.responseMs === null ? '—' : `${(r.responseMs / 1000).toFixed(1)} s`}</td>
                  <td>
                    {r.intervalBefore} → {r.intervalAfter} d
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && totalPages > 1 && (
        <nav className="pager" aria-label="Paginação do histórico">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>
          <span>
            Página {page} de {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </section>
  );
}
