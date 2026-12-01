import { Link } from 'react-router';
import { getDashboardToday } from '../api/dashboard';
import { useAuth } from '../auth/AuthContext';
import { errorText, useLoad } from '../hooks/useLoad';

function formatStudied(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 3600) {
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    return `${mm}:${String(totalSec % 60).padStart(2, '0')}`;
  }
  return `${Math.floor(totalSec / 3600)} h ${Math.floor((totalSec % 3600) / 60)} min`;
}

export function HomePage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad(getDashboardToday, []);

  return (
    <div className="page stack">
      <h1>Olá, {user?.username}</h1>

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

      {data && (
        <>
          <section className="panel stack" aria-labelledby="pending-title">
            <h2 id="pending-title">Cards pendentes hoje</h2>
            <p className="big-number">{data.pending.total}</p>
            <p className="muted">
              {data.pending.review} para revisar · {data.pending.new} novos
            </p>
            {data.pending.total === 0 && <p className="muted">Nada pendente por agora.</p>}
            {data.pending.total === 0 ? (
              <button type="button" className="primary" disabled>
                Revisar agora
              </button>
            ) : (
              <Link to="/review" className="button primary">
                Revisar agora
              </Link>
            )}
          </section>

          <dl className="counters" aria-label="Resumo do dia">
            <div>
              <dt>Tempo estudado hoje</dt>
              <dd>{formatStudied(data.studiedMs)}</dd>
            </div>
            <div>
              <dt>Revisões hoje</dt>
              <dd>{data.reviewsToday}</dd>
            </div>
            <div>
              <dt>Sequência</dt>
              <dd>
                {data.streak} {data.streak === 1 ? 'dia' : 'dias'}
              </dd>
            </div>
          </dl>
        </>
      )}

      <div className="actions">
        <Link to="/notes/new" className="button">
          Nova nota
        </Link>
        <Link to="/cards/new" className="button">
          Novo card
        </Link>
      </div>
    </div>
  );
}
