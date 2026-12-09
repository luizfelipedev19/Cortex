import { Link, useNavigate } from 'react-router';
import { listQuestions } from '../api/questions';
import { getTrackProgress } from '../api/stats';
import { listTracks } from '../api/tracks';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';
import { errorText, useLoad } from '../hooks/useLoad';
import { interleave, saveQueue } from '../lib/trainQueue';
import { shuffle } from './shuffle';

const SIZE = 10;
const TOPICS = 3;

interface Plan {
  topics: string[];
  ids: string[];
}

async function buildPlan(signal: AbortSignal): Promise<Plan | null> {
  const tracks = await listTracks(signal);
  const track = tracks.items.find((t) => t.examDate) ?? tracks.items[0];
  if (!track) return null;
  const progress = await getTrackProgress(track.id, signal);
  const weak = progress.weakTopics.slice(0, TOPICS);
  const names = new Map(progress.topics.map((t) => [t.topicId, t.name]));
  if (weak.length > 0) {
    const pages = await Promise.all(weak.map((topicId) => listQuestions({ topicId, pageSize: 50 }, signal)));
    const ids = interleave(pages.map((p) => shuffle(p.items.map((q) => q.id))), SIZE);
    return { topics: weak.map((id) => names.get(id) ?? 'Tema'), ids };
  }
  // Ainda sem histórico suficiente para apontar pontos fracos: treina com questões da trilha.
  const page = await listQuestions({ trackId: track.id, pageSize: 50 }, signal);
  return { topics: [], ids: shuffle(page.items.map((q) => q.id)).slice(0, SIZE) };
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
          {data.topics.length > 0
            ? `Vamos treinar ${data.ids.length} questões dos temas em que você mais erra:`
            : `Ainda não há histórico para apontar pontos fracos. Vamos treinar ${data.ids.length} questões variadas:`}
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
