import { useState } from 'react';
import { Link } from 'react-router';
import type { ExamSummary } from '@cortex/shared';
import { abandonExam, listExams } from '../api/exams';
import { listTracks } from '../api/tracks';
import { errorText, useLoad } from '../hooks/useLoad';
import { examStatusLabel } from './examLogic';
import { Loading } from '../components/Loading';
import { EmptyState } from '../components/EmptyState';

type Filter = 'active' | 'finished' | 'abandoned';

const FILTER_LABEL: Record<Filter, string> = {
  active: 'Em andamento / pausados',
  finished: 'Finalizados',
  abandoned: 'Abandonados',
};

function ExamRow({
  exam,
  trackName,
  onAbandon,
  busy,
}: {
  exam: ExamSummary;
  trackName: string;
  onAbandon: (e: ExamSummary) => void;
  busy: boolean;
}) {
  const active = exam.status === 'in_progress' || exam.status === 'paused';
  return (
    <tr>
      <td>{new Date(exam.startedAt).toLocaleString('pt-BR')}</td>
      <td className="wrap">{trackName}</td>
      <td>{examStatusLabel(exam.status, exam.finishReason)}</td>
      <td>
        {exam.answeredCount}/{exam.questionCount}
      </td>
      <td>
        {exam.score ? (
          <>
            {exam.score.scaled} ({Math.round(exam.score.pct * 100)}%){' '}
            <strong>{exam.score.passed ? '✓ Aprovado' : '✗ Reprovado'}</strong>
          </>
        ) : (
          '—'
        )}
      </td>
      <td>
        <div className="row">
          {active && (
            <>
              <Link to={`/exams/${exam.id}`} className="button">
                Continuar
              </Link>
              <button type="button" className="danger" disabled={busy} onClick={() => onAbandon(exam)}>
                Abandonar
              </button>
            </>
          )}
          {exam.status === 'finished' && (
            <Link to={`/exams/${exam.id}/result`} className="button">
              Ver resultado
            </Link>
          )}
        </div>
      </td>
    </tr>
  );
}

export function ExamsListPage() {
  const [trackId, setTrackId] = useState('');
  const [status, setStatus] = useState<Filter>('active');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tracks = useLoad(listTracks, []);
  const { data, error, loading, reload } = useLoad(
    (s) => listExams({ trackId: trackId || undefined, status, page, pageSize: 20 }, s),
    [trackId, status, page],
  );
  const trackNames = new Map((tracks.data?.items ?? []).map((t) => [t.id, t.name]));
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  async function onAbandon(e: ExamSummary) {
    if (
      !window.confirm(
        'Abandonar este simulado? Ele não terá nota e as respostas não serão contabilizadas. Não dá para desfazer.',
      )
    )
      return;
    setBusy(true);
    setActionError(null);
    try {
      await abandonExam(e.id);
      reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page-wide stack">
      <div className="page-head">
        <div>
          <h1>Simulados</h1>
          <p className="muted">Provas cronometradas com nota e revisão do que você errou.</p>
        </div>
        <div className="actions">
          <Link to="/exams/ai" className="button">
            Simulado com IA
          </Link>
          <Link to={trackId ? `/exams/new?trackId=${trackId}` : '/exams/new'} className="button primary">
            Novo simulado
          </Link>
        </div>
      </div>

      <div className="toolbar">
        <div className="opts" role="group" aria-label="Situação">
          {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              className="opt-btn"
              aria-pressed={status === f}
              onClick={() => {
                setStatus(f);
                setPage(1);
              }}
            >
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="toolbar-end">
          <label htmlFor="exams-track" className="sr-only">
            Trilha
          </label>
          <select
            id="exams-track"
            value={trackId}
            onChange={(e) => {
              setTrackId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as trilhas</option>
            {(tracks.data?.items ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)} <button onClick={reload}>Tentar de novo</button>
        </div>
      )}
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      {loading && !data && (
        <Loading />
      )}
      {data && data.items.length === 0 && (
        <EmptyState
          title="Nenhum simulado nesta lista"
          actions={
            <Link to="/exams/new" className="button primary">
              Montar um simulado
            </Link>
          }
        >
          Faça um simulado para ver sua nota aproximada e onde focar.
        </EmptyState>
      )}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table" aria-busy={loading}>
            <caption className="sr-only">Simulados, do mais recente para o mais antigo</caption>
            <thead>
              <tr>
                <th scope="col">Início</th>
                <th scope="col">Trilha</th>
                <th scope="col">Situação</th>
                <th scope="col">Respondidas</th>
                <th scope="col">Nota</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((e) => (
                <ExamRow
                  key={e.id}
                  exam={e}
                  trackName={trackNames.get(e.trackId) ?? '—'}
                  busy={busy}
                  onAbandon={(x) => void onAbandon(x)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && (
        <nav className="pager" aria-label="Paginação dos simulados">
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
    </div>
  );
}
