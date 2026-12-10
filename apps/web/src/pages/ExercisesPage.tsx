import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Dumbbell, Library, Lock, Sparkles, Target } from 'lucide-react';
import type { Difficulty, QuestionSummary } from '@cortex/shared';
import { listQuestions } from '../api/questions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { AiQuestionGenerator } from '../components/AiQuestionGenerator';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { flattenTopics } from '../components/topicTree';
import { useAiConfigured } from '../hooks/useAiConfigured';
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

  const aiOn = useAiConfigured();

  return (
    <div className="page page-wide stack">
      <header className="plan-head">
        <div>
          <h1>Exercícios</h1>
          <p className="muted">Monte um treino com as questões do seu banco ou comece por um treino pronto.</p>
        </div>
        <Link to="/questions" className="button">
          <Library size={16} strokeWidth={1.75} aria-hidden="true" /> Banco de questões
        </Link>
      </header>

      <section className="stack" aria-labelledby="quick-ex-title">
        <h2 id="quick-ex-title" className="sr-only">
          Treinos prontos
        </h2>
        <ul className="tiles">
          <li>
            <Link to="/train" className="tile">
              <Target size={26} strokeWidth={1.75} aria-hidden="true" />
              <strong>Pontos fracos</strong>
              <span className="muted">Treine os temas em que você mais erra.</span>
            </Link>
          </li>
          <li>
            <Link to="/exams/new" className="tile">
              <Dumbbell size={26} strokeWidth={1.75} aria-hidden="true" />
              <strong>Simulado completo</strong>
              <span className="muted">Prova com tempo, nota e revisão do que errou.</span>
            </Link>
          </li>
          <li>
            <Link to="/questions?situacao=missed" className="tile">
              <Library size={26} strokeWidth={1.75} aria-hidden="true" />
              <strong>Refazer os erros</strong>
              <span className="muted">Veja no banco só as questões que você já errou.</span>
            </Link>
          </li>
        </ul>
      </section>

      <form className="mw-grid" onSubmit={(e) => e.preventDefault()} aria-label="Gerador de exercícios">
        <div className="mw-steps">
          <section className="mw-step" aria-labelledby="x-s1">
            <span className="mw-num" aria-hidden="true">
              1
            </span>
            <div className="stack">
              <h2 id="x-s1">O que treinar?</h2>
              <div className="mw-fields">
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
              </div>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="x-s2">
            <span className="mw-num" aria-hidden="true">
              2
            </span>
            <div className="stack">
              <h2 id="x-s2">Quais questões?</h2>
              <div className="opts" role="group" aria-labelledby="x-s2">
                {(Object.keys(SCOPE_LABEL) as ExerciseScope[]).map((s) => (
                  <button key={s} type="button" className="opt-btn" aria-pressed={scope === s} onClick={() => setScope(s)}>
                    {SCOPE_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="x-s3">
            <span className="mw-num" aria-hidden="true">
              3
            </span>
            <div className="stack">
              <h2 id="x-s3">Quantas?</h2>
              <div className="opts" role="group" aria-labelledby="x-s3">
                {QUICK_COUNTS.map((n) => (
                  <button key={n} type="button" className="opt-btn" aria-pressed={count === n} onClick={() => setCount(n)}>
                    {n}
                  </button>
                ))}
                <label htmlFor="x-count" className="sr-only">
                  Quantidade personalizada
                </label>
                <input id="x-count" className="opt-number" type="number" inputMode="numeric" min={1} max={MAX_COUNT} value={count} onChange={(e) => setCount(Number(e.target.value))} />
              </div>
              <small className="muted">De 1 a {MAX_COUNT}.</small>
            </div>
          </section>
        </div>

        <aside className="mw-side panel stack" aria-labelledby="x-sum">
          <h2 id="x-sum">Seu treino</h2>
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
            <>
              <p className="mw-big" role="status">
                <strong>{willUse}</strong> {willUse === 1 ? 'exercício' : 'exercícios'}
              </p>
              <p className="muted">
                {available} de {total} {total === 1 ? 'questão disponível' : 'questões disponíveis'} com esses filtros.
                {available > 0 && available < wanted ? ` Só há ${available}, então o treino terá ${available}.` : ''}
              </p>
              <button type="button" className="primary lg" disabled={available === 0} onClick={start}>
                <Dumbbell size={18} strokeWidth={1.75} aria-hidden="true" /> {available === 0 ? 'Nada nesse escopo' : 'Começar'}
              </button>
            </>
          )}
        </aside>
      </form>

      <details className="panel plan-manage">
        <summary>
          {aiOn === false ? <Lock size={16} strokeWidth={1.75} aria-hidden="true" /> : <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />} Gerar questões novas com IA
          {aiOn === false ? ' (precisa de credencial de IA)' : ''}
        </summary>
        <div className="plan-manage-body">
          <AiQuestionGenerator topicId={topicId} initialTheme={params.get('tema') ?? ''} />
        </div>
      </details>
    </div>
  );
}
