import { Link, useNavigate } from 'react-router';
import type { QuestionSummary } from '@cortex/shared';
import { listQuestions } from '../api/questions';
import { getTrackProgress } from '../api/stats';
import { listTracks } from '../api/tracks';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { errorText, useLoad } from '../hooks/useLoad';
import { pickForTraining } from '../lib/exerciseSet';
import { saveQueue } from '../lib/trainQueue';

const SIZE = 10;
const TOPICS = 3;

interface Plan {
  topics: string[];
  ids: string[];
  /** O treino traz questões que a pessoa já errou. */
  hasErrors: boolean;
}

async function buildPlan(signal: AbortSignal): Promise<Plan | null> {
  const tracks = await listTracks(signal);
  const track = tracks.items.find((t) => t.examDate) ?? tracks.items[0];
  if (!track) return null;
  const progress = await getTrackProgress(track.id, signal);
  const weak = new Set(progress.weakTopics.slice(0, TOPICS));
  const names = new Map(progress.topics.map((t) => [t.topicId, t.name]));

  // Até 300 questões da trilha: o histórico de acertos e erros de cada uma decide o treino.
  const pool: QuestionSummary[] = [];
  for (let page = 1; page <= 3; page++) {
    const res = await listQuestions({ trackId: track.id, page, pageSize: 100 }, signal);
    pool.push(...res.items);
    if (pool.length >= res.total) break;
  }
  const ids = pickForTraining(pool, weak, SIZE);
  const used = new Set(pool.filter((q) => ids.includes(q.id) && q.topicId).map((q) => q.topicId as string));
  const topics = [...used].filter((id) => weak.has(id)).map((id) => names.get(id) ?? 'Tema');
  const hasErrors = pool.some((q) => ids.includes(q.id) && q.stats.attempts > q.stats.correct);
  return { topics, ids, hasErrors };
}

export function TrainPage() {
  const navigate = useNavigate();
  const { data, error, loading } = useLoad((s) => buildPlan(s), []);

  if (loading && data === undefined) return <Loading />;
  if (error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  if (!data || data.ids.length === 0) {
    return (
      <div className="page">
        <EmptyState
          title="Ainda não há o que treinar"
          mood="sleepy"
          actions={
            <Link to="/questions/new" className="button primary">
              Criar questão
            </Link>
          }
        >
          Cadastre questões nos temas da sua trilha. Quanto mais você responde, mais o treino acerta seus pontos fracos.
        </EmptyState>
      </div>
    );
  }

  function start() {
    if (!data) return;
    saveQueue(data.ids);
    void navigate(`/questions/${data.ids[0]}/practice`);
  }

  return (
    <div className="page stack">
      <h1>Treino de pontos fracos</h1>
      <div className="panel stack">
        <p>
          {data.hasErrors
            ? `Treino de hoje: ${data.ids.length} questões, começando pelas que você mais errou${data.topics.length > 0 ? ' e pelos temas fracos:' : '.'}`
            : `Ainda não há erros para focar. Vamos treinar ${data.ids.length} questões para criar seu histórico.`}
        </p>
        {data.topics.length > 0 && (
          <ul className="chips">
            {data.topics.map((t) => (
              <li key={t} className="chip chip-topic">
                {t}
              </li>
            ))}
          </ul>
        )}
        <div className="actions">
          <button type="button" className="primary lg" onClick={start}>
            Começar treino
          </button>
        </div>
      </div>
    </div>
  );
}
