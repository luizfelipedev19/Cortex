import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ChevronDown, ChevronRight, Dumbbell, FolderPlus, Pencil, Play, Sparkles, Trash2 } from 'lucide-react';
import type { Difficulty, QuestionSummary, QuestionType } from '@cortex/shared';
import { bulkQuestions, createCollection, deleteCollection, listCollections, renameCollection } from '../api/questionCollections';
import { deleteQuestion, listQuestions } from '../api/questions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { useTopicNames } from '../hooks/useTopicNames';
import { saveQueue } from '../lib/trainQueue';
import { tagLabel } from '../lib/exerciseSet';
import { shuffle } from './shuffle';
import { DIFFICULTY_LABEL, QUESTION_TYPE_LABEL } from './questionLabels';

const PAGE_SIZE = 25;
const AI_TAG = 'gerada-por-ia';
const STATUS = [
  ['', 'Todas'],
  ['unanswered', 'Novas'],
  ['missed', 'Erradas'],
  ['ai', 'Geradas por IA'],
] as const;
const TYPE_SHORT: Record<QuestionType, string> = { single: 'Única', multiple: 'Múltipla', true_false: 'V/F', essay: 'Dissertativa' };

const pct = (q: QuestionSummary['stats']) => (q.attempts ? Math.round((q.correct / q.attempts) * 100) : null);

/** Banco de questões: coleções à esquerda, busca e filtros no topo, linhas compactas e ações em lote. */
export function QuestionsListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const collection = params.get('colecao') ?? '';
  const search = params.get('busca') ?? '';
  const status = params.get('situacao') ?? '';
  const trackId = params.get('trackId') ?? '';
  const topicId = params.get('topicId') ?? '';
  const tag = params.get('tag') ?? '';
  const type = params.get('type') ?? '';
  const difficulty = params.get('difficulty') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [moveTo, setMoveTo] = useState('');

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
    setSelected(new Set());
  }

  const tracks = useLoad(listTracks, []);
  const topics = useLoad((s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })), [trackId]);
  const rows = useMemo(() => flattenTopics(topics.data?.items ?? []), [topics.data]);
  const topicNames = useTopicNames();
  const collections = useLoad((s) => listCollections(s), []);
  const filter = {
    collectionId: collection || undefined,
    q: search || undefined,
    status: (status || undefined) as 'unanswered' | 'missed' | 'ai' | undefined,
    trackId: trackId || undefined,
    topicId: topicId || undefined,
    tag: tag || undefined,
    type: (type || undefined) as QuestionType | undefined,
    difficulty: (difficulty || undefined) as Difficulty | undefined,
  };
  const questions = useLoad((s) => listQuestions({ ...filter, page, pageSize: PAGE_SIZE }, s), [page, collection, search, status, trackId, topicId, tag, type, difficulty]);

  const list = questions.data?.items ?? [];
  const total = questions.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const cols = collections.data;
  const current = cols?.items.find((c) => c.id === collection) ?? null;
  const advanced = [trackId, topicId, tag, type, difficulty].filter(Boolean).length;

  const accuracy = useMemo(() => {
    const a = (cols?.items ?? []).reduce((n, c) => n + c.attempts, 0);
    const c = (cols?.items ?? []).reduce((n, x) => n + x.correct, 0);
    return a ? Math.round((c / a) * 100) : null;
  }, [cols]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: 'ok', text: ok });
      setSelected(new Set());
      questions.reload();
      collections.reload();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function train(ids: string[]) {
    if (ids.length === 0) return;
    saveQueue(shuffle(ids));
    void navigate(`/questions/${shuffle(ids)[0]}/practice`);
  }

  /** Treina tudo o que o filtro atual mostra (até 200 questões). */
  async function trainFiltered() {
    setBusy(true);
    try {
      const ids: string[] = [];
      for (let p = 1; p <= 2; p++) {
        const r = await listQuestions({ ...filter, page: p, pageSize: 100 });
        ids.push(...r.items.map((i) => i.id));
        if (ids.length >= r.total) break;
      }
      if (ids.length === 0) setMsg({ kind: 'error', text: 'Nenhuma questão para treinar com esses filtros.' });
      else {
        const order = shuffle(ids);
        saveQueue(order);
        void navigate(`/questions/${order[0]}/practice`);
      }
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };
  const allOnPage = list.length > 0 && list.every((q) => selected.has(q.id));

  return (
    <div className="page page-wide qb">
      <div className="page-head">
        <h1>Banco de questões</h1>
        <div className="row">
          <Link to="/exercises" className="button">
            <Dumbbell size={16} strokeWidth={1.75} aria-hidden="true" /> Gerar exercícios
          </Link>
          <Link to="/questions/transfer" className="button">
            Importar/Exportar
          </Link>
          <Link to="/questions/new" className="button primary">
            Nova questão
          </Link>
        </div>
      </div>

      {cols && (
        <p className="qb-summary" role="status">
          <strong>{cols.total}</strong> {cols.total === 1 ? 'questão' : 'questões'} em <strong>{cols.items.length}</strong>{' '}
          {cols.items.length === 1 ? 'coleção' : 'coleções'}
          {accuracy !== null ? ` · ${accuracy}% de acerto nas coleções` : ''}
        </p>
      )}

      <div className="qb-layout">
        <aside className="qb-side" aria-label="Coleções">
          <button type="button" className="qb-col" aria-current={!collection ? 'true' : undefined} onClick={() => update({ colecao: '' })}>
            <span>Todas as questões</span>
            <small>{cols?.total ?? '…'}</small>
          </button>
          <button type="button" className="qb-col" aria-current={collection === 'none' ? 'true' : undefined} onClick={() => update({ colecao: 'none' })}>
            <span>Sem coleção</span>
            <small>{cols?.uncollected ?? '…'}</small>
          </button>
          {cols?.items.map((c) => {
            const rate = c.attempts ? Math.round((c.correct / c.attempts) * 100) : null;
            return (
              <button key={c.id} type="button" className="qb-col" aria-current={collection === c.id ? 'true' : undefined} onClick={() => update({ colecao: c.id })}>
                <span className="qb-col-name">{c.name}</span>
                <small>{c.total}</small>
                <span className="qb-mini" aria-hidden="true">
                  <i style={{ width: `${rate ?? 0}%` }} />
                </span>
              </button>
            );
          })}
          <form
            className="qb-new"
            onSubmit={(e) => {
              e.preventDefault();
              const name = newName.trim();
              if (name) void run(async () => update({ colecao: (await createCollection(name)).id }), `Coleção “${name}” criada.`).then(() => setNewName(''));
            }}
          >
            <label htmlFor="qb-new" className="sr-only">
              Nome da nova coleção
            </label>
            <input id="qb-new" placeholder="Nova coleção" maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button type="submit" aria-label="Criar coleção" disabled={busy || !newName.trim()}>
              <FolderPlus size={16} aria-hidden="true" />
            </button>
          </form>
        </aside>

        <section className="qb-main">
          {current && (
            <div className="qb-colhead">
              <h2>{current.name}</h2>
              <span className="muted">
                {current.total} {current.total === 1 ? 'questão' : 'questões'}
                {current.unanswered > 0 && ` · ${current.unanswered} novas`}
                {current.attempts > 0 && ` · ${Math.round((current.correct / current.attempts) * 100)}% de acerto`}
              </span>
              <span className="qb-colactions">
                <button type="button" className="primary" disabled={busy || current.total === 0} onClick={() => void trainFiltered()}>
                  <Play size={15} aria-hidden="true" /> Treinar esta coleção
                </button>
                <button
                  type="button"
                  aria-label="Renomear coleção"
                  title="Renomear"
                  onClick={() => {
                    const name = window.prompt('Novo nome da coleção:', current.name)?.trim();
                    if (name) void run(() => renameCollection(current.id, name), 'Coleção renomeada.');
                  }}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="danger"
                  aria-label="Excluir coleção"
                  title="Excluir a coleção (as questões ficam)"
                  onClick={() => {
                    if (window.confirm(`Excluir a coleção “${current.name}”? As ${current.total} questões continuam no banco, sem coleção.`)) {
                      void run(() => deleteCollection(current.id), 'Coleção excluída.').then(() => update({ colecao: '' }));
                    }
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </span>
            </div>
          )}

          <div className="qb-toolbar">
            <label htmlFor="qb-search" className="sr-only">
              Buscar questões
            </label>
            <input
              id="qb-search"
              type="search"
              placeholder="Buscar no texto das questões"
              key={search}
              defaultValue={search}
              onKeyDown={(e) => {
                if (e.key === 'Enter') update({ busca: e.currentTarget.value.trim() });
              }}
              onBlur={(e) => e.target.value.trim() !== search && update({ busca: e.target.value.trim() })}
            />
            <div className="qb-chips" role="group" aria-label="Situação">
              {STATUS.map(([v, l]) => (
                <button key={v} type="button" className="choice" aria-pressed={status === v} onClick={() => update({ situacao: v })}>
                  {v === 'ai' && <Sparkles size={13} aria-hidden="true" />} {l}
                </button>
              ))}
            </div>
            <button type="button" disabled={busy || total === 0} onClick={() => void trainFiltered()}>
              <Play size={15} aria-hidden="true" /> Treinar estas
            </button>
          </div>

          <details className="qb-adv" open={advanced > 0}>
            <summary>Mais filtros{advanced > 0 ? ` (${advanced})` : ''}</summary>
            <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Filtros avançados">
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
                  <option value="">{trackId ? 'Todos' : 'Escolha a trilha'}</option>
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
                  onBlur={(e) => e.target.value.trim().toLowerCase() !== tag && update({ tag: e.target.value.trim().toLowerCase() })}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
              </div>
              <div>
                <label htmlFor="f-type">Tipo</label>
                <select id="f-type" value={type} onChange={(e) => update({ type: e.target.value })}>
                  <option value="">Todos</option>
                  {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map((t) => (
                    <option key={t} value={t}>
                      {QUESTION_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-difficulty">Dificuldade</label>
                <select id="f-difficulty" value={difficulty} onChange={(e) => update({ difficulty: e.target.value })}>
                  <option value="">Todas</option>
                  {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_LABEL[d]}
                    </option>
                  ))}
                </select>
              </div>
            </form>
          </details>

          {selected.size > 0 && (
            <div className="qb-bulk" role="region" aria-label="Ações em lote">
              <strong>{selected.size} selecionadas</strong>
              <select aria-label="Mover para a coleção" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="">Mover para…</option>
                <option value="none">Sem coleção</option>
                {cols?.items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !moveTo}
                onClick={() => void run(() => bulkQuestions({ action: 'move', ids: [...selected], collectionId: moveTo === 'none' ? null : moveTo }), 'Questões movidas.').then(() => setMoveTo(''))}
              >
                Mover
              </button>
              <button type="button" disabled={busy} onClick={() => void train([...selected])}>
                <Play size={15} aria-hidden="true" /> Treinar
              </button>
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => window.confirm(`Excluir ${selected.size} questões? O histórico de tentativas é mantido.`) && void run(() => bulkQuestions({ action: 'delete', ids: [...selected] }), 'Questões excluídas.')}
              >
                <Trash2 size={15} aria-hidden="true" /> Excluir
              </button>
              <button type="button" onClick={() => setSelected(new Set())}>
                Limpar
              </button>
            </div>
          )}

          {msg && (
            <p className={msg.kind === 'error' ? 'error' : 'success'} role={msg.kind === 'error' ? 'alert' : 'status'}>
              {msg.text}
            </p>
          )}
          {questions.loading && !questions.data && <Loading />}
          {questions.error !== null && (
            <div className="error" role="alert">
              {errorText(questions.error)} <button onClick={questions.reload}>Tentar de novo</button>
            </div>
          )}

          {questions.data && list.length === 0 && (
            <EmptyState
              title={search || status || advanced ? 'Nada encontrado' : 'Nenhuma questão aqui'}
              actions={
                <>
                  <Link to="/exercises" className="button primary">
                    Gerar com IA
                  </Link>
                  <Link to="/questions/new" className="button">
                    Nova questão
                  </Link>
                </>
              }
            >
              {search || status || advanced ? 'Tente outros termos ou limpe os filtros.' : 'Cadastre, importe ou gere questões para treinar e montar simulados.'}
            </EmptyState>
          )}

          {list.length > 0 && (
            <>
              <label className="check qb-all">
                <input
                  type="checkbox"
                  checked={allOnPage}
                  onChange={() => setSelected(allOnPage ? new Set() : new Set(list.map((q) => q.id)))}
                />
                Selecionar a página ({list.length}) · {total} no total
              </label>
              <ul className="qb-rows" aria-busy={questions.loading}>
                {list.map((q) => {
                  const isOpen = open.has(q.id);
                  const rate = pct(q.stats);
                  const ai = q.tags.includes(AI_TAG);
                  return (
                    <li key={q.id} className={`qb-row${isOpen ? ' is-open' : ''}`} data-difficulty={q.difficulty}>
                      <div className="qb-line">
                        <input type="checkbox" aria-label="Selecionar questão" checked={selected.has(q.id)} onChange={() => setSelected(toggle(selected, q.id))} />
                        <button type="button" className="qb-text" aria-expanded={isOpen} onClick={() => setOpen(toggle(open, q.id))} title={q.preview}>
                          {isOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                          <span>{q.preview || '(sem texto)'}</span>
                        </button>
                        {ai && <Sparkles className="qb-ai" size={15} aria-label="Gerada por IA" />}
                        <span className="qb-type">{TYPE_SHORT[q.type]}</span>
                        <span className={`qb-rate${rate === null ? ' is-new' : rate < 50 ? ' is-low' : ''}`} title="Taxa de acerto">
                          {rate === null ? 'nova' : `${rate}%`}
                        </span>
                        <Link to={`/questions/${q.id}/practice`} className="button qb-play" aria-label="Praticar esta questão" title="Praticar">
                          <Play size={15} aria-hidden="true" />
                        </Link>
                      </div>
                      {isOpen && (
                        <div className="qb-detail">
                          <p>{q.preview}</p>
                          <div className="chips">
                            <span className="chip">{QUESTION_TYPE_LABEL[q.type]}</span>
                            <span className="chip">{DIFFICULTY_LABEL[q.difficulty]}</span>
                            <span className="chip">Peso {q.weight}</span>
                            {q.topicId && <span className="chip chip-topic">{topicNames.data?.get(q.topicId) ?? 'Tema'}</span>}
                            {q.tags
                              .filter((t) => t !== AI_TAG)
                              .map((t) => (
                                <span key={t} className="chip" title={t}>
                                  {tagLabel(t)}
                                </span>
                              ))}
                            {q.stats.attempts > 0 && (
                              <span className="chip">
                                {q.stats.correct}/{q.stats.attempts} acertos
                              </span>
                            )}
                          </div>
                          <div className="row">
                            <Link to={`/questions/${q.id}/practice`} className="button primary">
                              <Play size={15} aria-hidden="true" /> Praticar
                            </Link>
                            <Link to={`/questions/${q.id}/edit`} className="button">
                              <Pencil size={15} aria-hidden="true" /> Editar
                            </Link>
                            <button
                              type="button"
                              className="danger"
                              disabled={busy}
                              onClick={() => window.confirm('Excluir esta questão? O histórico de tentativas é mantido.') && void run(() => deleteQuestion(q.id), 'Questão excluída.')}
                            >
                              <Trash2 size={15} aria-hidden="true" /> Excluir
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {questions.data && totalPages > 1 && (
            <nav className="pager" aria-label="Paginação">
              <button type="button" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
                Anterior
              </button>
              <span>
                Página {page} de {totalPages}
              </span>
              <button type="button" disabled={page >= totalPages} onClick={() => update({ page: String(page + 1) })}>
                Próxima
              </button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
