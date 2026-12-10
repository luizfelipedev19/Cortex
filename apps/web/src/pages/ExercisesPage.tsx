import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Dumbbell, Library, Sparkles, Target } from 'lucide-react';
import type { Difficulty, QuestionSummary } from '@cortex/shared';
import { listQuestions } from '../api/questions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { AiQuestionGenerator } from '../components/AiQuestionGenerator';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { SCOPE_LABEL, inScope, pickExercises } from '../lib/exerciseSet';
import type { ExerciseScope } from '../lib/exerciseSet';
import { saveQueue } from '../lib/trainQueue';
import { DIFFICULTY_LABEL } from './questionLabels';

const QUICK_COUNTS = [5, 10, 20, 30, 50] as const;
const MAX_COUNT = 200;
/** A API pagina em até 100; o gerador olha as primeiras 3 páginas (300 questões) do filtro escolhido. */
const PAGES = 3;

async function loadCandidates(
  filter: { trackId?: string; topicId?: string; difficulty?: Difficulty },
  signal: AbortSignal,
): Promise<QuestionSummary[]> {
  const out: QuestionSummary[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const res = await listQuestions({ ...filter, page, pageSize: 100 }, signal);
    out.push(...res.items);
    if (out.length >= res.total) break;
  }
  return out;
}

/** Área de exercícios: monta uma série de questões por tema, dificuldade e situação (novas, com erro). */
export function ExercisesPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tracks = useLoad(listTracks, []);
  const [trackId, setTrackId] = useState(params.get('trackId') ?? '');
  const [topicId, setTopicId] = useState(params.get('topicId') ?? '');
  const [difficulty, setDifficulty] = useState('');
  const [scope, setScope] = useState<ExerciseScope>('all');
  const [count, setCount] = useState<number>(10);

  const topics = useLoad(
    (s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })),
    [trackId],
  );
  const rows = useMemo(() => flattenTopics(topics.data?.items ?? []), [topics.data]);

  const candidates = useLoad(
    (s) =>
      loadCandidates(
        {
          trackId: trackId || undefined,
          topicId: topicId || undefined,
          difficulty: (difficulty || undefined) as Difficulty | undefined,
        },
        s,
      ),
    [trackId, topicId, difficulty],
  );

  const available = useMemo(
    () => (candidates.data ?? []).filter((q) => inScope(q, scope)).length,
    [candidates.data, scope],
  );
  const total = candidates.data?.length ?? 0;
  const wanted = Math.min(MAX_COUNT, Math.max(1, Math.floor(count) || 1));
  const willUse = Math.min(wanted, available);

  function start() {
    const ids = pickExercises(candidates.data ?? [], scope, wanted);
    if (ids.length === 0) return;
    saveQueue(ids);
    void navigate(`/questions/${ids[0]}/practice`);
  }

  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Exercícios</h1>
        <Link to="/questions" className="button">
          <Library size={16} strokeWidth={1.75} aria-hidden="true" /> Banco de questões
        </Link>
      </div>

      <section className="panel stack" aria-labelledby="gen-title">
        <h2 id="gen-title">
          <Sparkles size={20} strokeWidth={1.75} aria-hidden="true" /> Gerar exercícios
        </h2>
        <p className="muted">Escolha o tema e o tipo de treino. O Cortexo sorteia as questões do seu banco.</p>

        <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Gerador de exercícios">
          <div>
            <label htmlFor="x-track">Trilha</label>
            <select
              id="x-track"
              value={trackId}
              onChange={(e) => {
                setTrackId(e.target.value);
                setTopicId('');
              }}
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
            <label htmlFor="x-topic">Tema</label>
            <select id="x-topic" value={topicId} disabled={!trackId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">Todos os temas</option>
              {rows.map((r) => (
                <option key={r.topic.id} value={r.topic.id}>
                  {'— '.repeat(r.depth)}
                  {r.topic.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="x-diff">Dificuldade</label>
            <select id="x-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">Qualquer</option>
              {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABEL[d]}
                </option>
              ))}
            </select>
          </div>
        </form>

        <fieldset className="choice-row">
          <legend>Quais questões</legend>
          {(Object.keys(SCOPE_LABEL) as ExerciseScope[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={scope === s} className="choice" onClick={() => setScope(s)}>
              {SCOPE_LABEL[s]}
            </button>
          ))}
        </fieldset>

        <div className="field-block count-field">
          <label htmlFor="x-count">Quantas questões</label>
          <div className="count-row">
            <input
              id="x-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_COUNT}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
            {QUICK_COUNTS.map((n) => (
              <button key={n} type="button" className="choice" aria-pressed={count === n} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
          <small className="muted">
            Você escolhe de 1 a {MAX_COUNT}.{available > 0 && available < wanted ? ` Só há ${available} disponíveis com esses filtros.` : ''}
          </small>
        </div>

        {candidates.loading && !candidates.data && <Loading rows={1} />}
        {candidates.error !== null && (
          <p className="error" role="alert">
            {errorText(candidates.error)}
          </p>
        )}
        {candidates.data && total === 0 && (
          <EmptyState
            title="Nenhuma questão nesse tema"
            mood="sleepy"
            actions={
              <>
                <Link to="/questions/new" className="button primary">
                  Criar questão
                </Link>
                <Link to="/questions/transfer" className="button">
                  Importar
                </Link>
              </>
            }
          >
            Cadastre ou importe questões desse tema para poder treinar.
          </EmptyState>
        )}
        {candidates.data && total > 0 && (
          <div className="actions">
            <button type="button" className="primary lg" disabled={available === 0} onClick={start}>
              <Dumbbell size={18} strokeWidth={1.75} aria-hidden="true" />{' '}
              {available === 0 ? 'Nada nesse escopo' : `Começar ${willUse} ${willUse === 1 ? 'exercício' : 'exercícios'}`}
            </button>
            <span className="muted" role="status">
              {available} de {total} {total === 1 ? 'questão disponível' : 'questões disponíveis'} com esses filtros
            </span>
          </div>
        )}
      </section>

      <AiQuestionGenerator topicId={topicId} initialTheme={params.get('tema') ?? ''} />

      <section className="stack" aria-labelledby="quick-ex-title">
        <h2 id="quick-ex-title">Treinos prontos</h2>
        <ul className="quick">
          <li>
            <Link to="/train">
              <Target size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Pontos fracos: os temas em que você mais erra</span>
            </Link>
          </li>
          <li>
            <Link to="/exams/new">
              <Dumbbell size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Simulado completo, com tempo e nota</span>
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
