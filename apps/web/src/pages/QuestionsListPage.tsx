import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Dumbbell, Pencil, Play, Trash2 } from 'lucide-react';
import type { Difficulty, QuestionSummary, QuestionType } from '@cortex/shared';
import { deleteQuestion, listQuestions } from '../api/questions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { useTopicNames } from '../hooks/useTopicNames';
import { DIFFICULTY_LABEL, QUESTION_TYPE_LABEL } from './questionLabels';
import { Loading } from '../components/Loading';
import { EmptyState } from '../components/EmptyState';
import { tagLabel } from '../lib/exerciseSet';

const PAGE_SIZE = 20;

function accuracy(q: QuestionSummary): string {
  const { attempts, correct } = q.stats;
  if (attempts === 0) return '—';
  return `${Math.round((correct / attempts) * 100)}% (${correct}/${attempts})`;
}

export function QuestionsListPage() {
  const [params, setParams] = useSearchParams();
  const trackId = params.get('trackId') ?? '';
  const topicId = params.get('topicId') ?? '';
  const tag = params.get('tag') ?? '';
  const type = params.get('type') ?? '';
  const difficulty = params.get('difficulty') ?? '';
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
  const topicNames = useTopicNames();

  const questions = useLoad(
    (s) =>
      listQuestions(
        {
          page,
          pageSize: PAGE_SIZE,
          trackId: trackId || undefined,
          topicId: topicId || undefined,
          tag: tag || undefined,
          type: (type || undefined) as QuestionType | undefined,
          difficulty: (difficulty || undefined) as Difficulty | undefined,
        },
        s,
      ),
    [page, trackId, topicId, tag, type, difficulty],
  );

  const totalPages = questions.data
    ? Math.max(1, Math.ceil(questions.data.total / questions.data.pageSize))
    : 1;

  async function onDelete(q: QuestionSummary) {
    if (
      !window.confirm(
        'Excluir esta questão? Ela some das listas e da prática, mas o histórico de tentativas é mantido.',
      )
    )
      return;
    setBusyId(q.id);
    setActionError(null);
    try {
      await deleteQuestion(q.id);
      questions.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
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
            {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-difficulty">Dificuldade</label>
          <select
            id="f-difficulty"
            value={difficulty}
            onChange={(e) => update({ difficulty: e.target.value })}
          >
            <option value="">Todas</option>
            {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABEL[d]}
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
      {questions.loading && !questions.data && (
        <Loading />
      )}
      {questions.error !== null && (
        <div className="error" role="alert">
          {errorText(questions.error)} <button onClick={questions.reload}>Tentar de novo</button>
        </div>
      )}
      {questions.data && questions.data.items.length === 0 && (
        <EmptyState
          title="Nenhuma questão encontrada"
          actions={
            <>
              <Link to="/questions/new" className="button primary">
                Nova questão
              </Link>
              <Link to="/questions/transfer" className="button">
                Importar
              </Link>
            </>
          }
        >
          Cadastre questões ou importe um arquivo para treinar e montar simulados.
        </EmptyState>
      )}
      {questions.data && questions.data.items.length > 0 && (
        <>
        <p className="muted" role="status">
          {questions.data.total} {questions.data.total === 1 ? 'questão' : 'questões'}
        </p>
        <ul className="list q-list" aria-busy={questions.loading}>
          {questions.data.items.map((q) => (
            <li key={q.id} className="q-card" data-difficulty={q.difficulty}>
              <Link to={`/questions/${q.id}/edit`} className="q-title">
                {q.preview || '(sem texto)'}
              </Link>
              <div className="chips">
                <span className="chip">{QUESTION_TYPE_LABEL[q.type]}</span>
                <span className="chip">{DIFFICULTY_LABEL[q.difficulty]}</span>
                <span className="chip">Peso {q.weight}</span>
                {q.topicId && (
                  <span className="chip chip-topic">
                    {topicNames.data?.get(q.topicId) ?? 'Tema'}
                  </span>
                )}
                {q.tags.map((t) => (
                  <span key={t} className="chip" title={t}>
                    {tagLabel(t)}
                  </span>
                ))}
              </div>
              <div className="q-foot">
                <span className="q-acc" title="Taxa de acerto">
                  <span className="xp-bar" aria-hidden="true">
                    <span style={{ width: `${q.stats.attempts ? Math.round((q.stats.correct / q.stats.attempts) * 100) : 0}%` }} />
                  </span>
                  <small className="muted">{q.stats.attempts ? `Acerto ${accuracy(q)}` : 'Nunca respondida'}</small>
                </span>
                <span className="row">
                  <Link to={`/questions/${q.id}/practice`} className="button primary">
                    <Play size={15} strokeWidth={2} aria-hidden="true" /> Praticar
                  </Link>
                  <Link to={`/questions/${q.id}/edit`} className="button" aria-label="Editar questão" title="Editar">
                    <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    className="danger"
                    aria-label="Excluir questão"
                    title="Excluir"
                    disabled={busyId === q.id}
                    onClick={() => void onDelete(q)}
                  >
                    <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}

      {questions.data && totalPages > 1 && (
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
