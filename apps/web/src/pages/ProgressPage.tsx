import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ExamEvolutionPoint, ProgressResponse, TopicStatus, Track } from '@cortex/shared';
import { getExamsEvolution, getTrackProgress } from '../api/stats';
import { listTracks } from '../api/tracks';
import { updateTopic } from '../api/topics';
import { errorText, useLoad } from '../hooks/useLoad';
import {
  CHART_MARGIN,
  TOPIC_STATUSES,
  chartPoints,
  daysToExamText,
  formatDuration,
  groupTopicsByDomain,
  passPctOf,
  pctText,
  ratioPct,
  statusIcon,
  statusLabel,
} from './progressLogic';
import { Loading } from '../components/Loading';

const CHART_W = 480;
const CHART_H = 200;
const dateText = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

function EvolutionChart({ items }: { items: ExamEvolutionPoint[] }) {
  const chart = chartPoints(items, CHART_W, CHART_H);
  const last = items[items.length - 1];
  const summary = last
    ? `Evolução da nota em ${items.length} simulados. Último: ${Math.round(last.pct * 100)}%. ` +
      `Aprovação em ${Math.round(chart.passPct ?? 0)}%. Os mesmos dados estão na tabela abaixo.`
    : '';
  return (
    <div className="stack">
      <svg
        className="evo-chart"
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        role="img"
        aria-label={summary}
      >
        {chart.ticks.map((t) => (
          <g key={t.pct}>
            <line
              x1={chart.plot.left}
              x2={chart.plot.right}
              y1={t.y}
              y2={t.y}
              className="evo-grid"
            />
            <text x={CHART_MARGIN.left - 6} y={t.y + 4} textAnchor="end" className="evo-text">
              {t.pct}%
            </text>
          </g>
        ))}
        {chart.passY !== null && (
          <g>
            <line
              x1={chart.plot.left}
              x2={chart.plot.right}
              y1={chart.passY}
              y2={chart.passY}
              className="evo-pass"
            />
            <text x={chart.plot.right} y={chart.passY - 4} textAnchor="end" className="evo-text">
              Aprovação
            </text>
          </g>
        )}
        {chart.points.length > 1 && <polyline points={chart.line} className="evo-line" />}
        {chart.points.map((p) => (
          // Aprovado = círculo cheio; reprovado = quadrado vazado (forma, não só cor).
          <g key={p.item.examId}>
            {p.item.passed ? (
              <circle cx={p.x} cy={p.y} r={5} className="evo-dot ok" />
            ) : (
              <rect x={p.x - 4.5} y={p.y - 4.5} width={9} height={9} className="evo-dot bad" />
            )}
          </g>
        ))}
      </svg>
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">
            Notas dos simulados finalizados, do mais antigo ao mais recente
          </caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Nota</th>
              <th scope="col">%</th>
              <th scope="col">Aprovação</th>
              <th scope="col">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.examId}>
                <td>
                  <Link to={`/exams/${i.examId}/result`}>{dateText(i.finishedAt)}</Link>
                </td>
                <td>
                  {i.scaled} ({i.scaleMin}–{i.scaleMax})
                </td>
                <td>{Math.round(i.pct * 100)}%</td>
                <td>{Math.round(passPctOf(i))}%</td>
                <td>{i.passed ? '✓ Aprovado' : '✗ Reprovado'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Evolution({ trackId }: { trackId: string }) {
  const { data, error, loading, reload } = useLoad(
    (s) => getExamsEvolution(trackId, 50, s),
    [trackId],
  );
  return (
    <section className="panel stack" aria-labelledby="evo-h">
      <h2 id="evo-h">Evolução da nota</h2>
      {loading && !data && (
        <Loading />
      )}
      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)} <button onClick={reload}>Tentar de novo</button>
        </div>
      )}
      {data && data.items.length === 0 && (
        <p className="muted">
          Faça um simulado para ver a evolução.{' '}
          <Link to={`/exams/new?trackId=${trackId}`}>Novo simulado</Link>
        </p>
      )}
      {data && data.items.length > 0 && <EvolutionChart items={data.items} />}
    </section>
  );
}

function Header({ track, trackId }: { track: ProgressResponse['track']; trackId: string }) {
  const last = track.lastScore;
  return (
    <section className="panel stack" aria-labelledby="hdr-h">
      <h2 id="hdr-h">Prova</h2>
      <p className="big-number prova-count" role="status">
        {track.daysToExam === null ? (
          <Link to="/tracks">{daysToExamText(null)}</Link>
        ) : (
          daysToExamText(track.daysToExam)
        )}
      </p>
      {track.examDate && (
        <p className="muted">Data da prova: {dateText(`${track.examDate}T12:00:00`)}</p>
      )}
      <dl className="counters">
        <div>
          <dt>Meta de nota</dt>
          <dd>{track.targetScore ?? '—'}</dd>
        </div>
        <div>
          <dt>Nota mínima de aprovação</dt>
          <dd>{track.passScore}</dd>
        </div>
        <div>
          <dt>Última nota</dt>
          <dd>
            {last ? (
              <>
                {last.scaled}{' '}
                <span className="muted prova-small">
                  ({Math.round(last.pct * 100)}%) {last.passed ? '✓ Aprovado' : '✗ Reprovado'}
                </span>
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>
      <div className="actions">
        <Link to={`/exams/new?trackId=${trackId}`} className="button">
          Novo simulado
        </Link>
      </div>
    </section>
  );
}

export function ProgressPage() {
  const [params, setParams] = useSearchParams();
  const tracks = useLoad(listTracks, []);

  if (tracks.loading && !tracks.data) {
    return (
      <Loading />
    );
  }
  if (tracks.error !== null || !tracks.data) {
    return (
      <div className="page stack">
        <h1>Progresso</h1>
        <div className="error" role="alert">
          {errorText(tracks.error)} <button onClick={tracks.reload}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  const list = tracks.data.items;
  const wanted = params.get('trackId');
  const track = list.find((t) => t.id === wanted) ?? list[0];

  return (
    <div className="page page-wide stack">
      <header className="plan-head">
        <div>
          <h1>Progresso</h1>
          <p className="muted">Onde você está em cada tema, o que precisa de reforço e como anda a sua prova.</p>
        </div>
        {track && (
          <div className="plan-track">
            <label htmlFor="progress-track" className="sr-only">
              Trilha
            </label>
            <select id="progress-track" value={track.id} onChange={(e) => setParams({ trackId: e.target.value })}>
              {list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>
      {!track ? (
        <p className="muted">
          Você ainda não tem trilhas. <Link to="/tracks">Criar uma trilha</Link>
        </p>
      ) : (
        <TrackProgress key={track.id} track={track} />
      )}
    </div>
  );
}

function TrackProgress({ track }: { track: Track }) {
  const { data, error, loading, reload } = useLoad(
    (s) => getTrackProgress(track.id, s),
    [track.id],
  );
  // Overrides já gravados nesta sessão; evitam recarregar o relatório inteiro a cada troca.
  const [overrides, setOverrides] = useState<Record<string, TopicStatus | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  async function onOverride(topicId: string, value: string) {
    const next = value === '' ? null : (value as TopicStatus);
    setBusyId(topicId);
    setRowError(null);
    try {
      await updateTopic(topicId, { statusOverride: next });
      setOverrides((cur) => ({ ...cur, [topicId]: next }));
    } catch (err) {
      setRowError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {loading && !data && (
        <Loading />
      )}
      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)} <button onClick={reload}>Tentar de novo</button>
        </div>
      )}
      {data && (
        <>
          <Header track={data.track} trackId={track.id} />
          <Evolution trackId={track.id} />
          <WeakTopics data={data} trackId={track.id} />
          <TopicsTable
            data={data}
            overrides={overrides}
            busyId={busyId}
            rowError={rowError}
            onOverride={(id, v) => void onOverride(id, v)}
          />
        </>
      )}
    </>
  );
}

function WeakTopics({ data, trackId }: { data: ProgressResponse; trackId: string }) {
  const byId = new Map(data.topics.map((t) => [t.topicId, t]));
  const weak = data.weakTopics.flatMap((id) => {
    const t = byId.get(id);
    return t ? [t] : [];
  });
  return (
    <section className="stack" aria-labelledby="weak-h">
      <h2 id="weak-h">Pontos fracos</h2>
      {weak.length === 0 ? (
        <p className="panel muted">Nenhum ponto fraco por enquanto. Os temas aparecem aqui depois de algumas questões respondidas.</p>
      ) : (
        <ul className="tiles">
          {weak.map((t) => {
            const acc = ratioPct(t.questions.correct, t.questions.attempts);
            return (
              <li key={t.topicId} className="tile weak-tile">
                <strong>{t.name}</strong>
                <span className="weak-acc">{pctText(acc)}</span>
                <span className="muted">
                  de acerto · {t.questions.attempted}/{t.questions.total} questões tentadas
                </span>
                <div className="actions">
                  <Link to={`/questions?trackId=${trackId}&topicId=${t.topicId}`} className="button primary sm">
                    Praticar
                  </Link>
                  <Link to={`/cards?trackId=${trackId}&topicId=${t.topicId}`} className="button sm">
                    Ver cards
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TopicsTable({
  data,
  overrides,
  busyId,
  rowError,
  onOverride,
}: {
  data: ProgressResponse;
  overrides: Record<string, TopicStatus | null>;
  busyId: string | null;
  rowError: string | null;
  onOverride: (topicId: string, value: string) => void;
}) {
  const groups = groupTopicsByDomain(data.topics, data.domains);
  return (
    <section className="stack" aria-labelledby="topics-h">
      <h2 id="topics-h">Temas</h2>
      {rowError && (
        <p className="error" role="alert">
          {rowError}
        </p>
      )}
      {groups.length === 0 && (
        <p className="panel muted">
          Esta trilha ainda não tem temas. <Link to="/tracks">Criar temas</Link>
        </p>
      )}
      {groups.map((g) => {
        const dom = data.domains.find((d) => d.domainId === g.domainId);
        const attempted = g.rows.reduce((n, r) => n + r.topic.questions.attempted, 0);
        const total = g.rows.reduce((n, r) => n + r.topic.questions.total, 0);
        const domPct = total > 0 ? Math.round((attempted / total) * 100) : 0;
        return (
          <div key={g.domainId ?? 'none'} className="panel stack topic-group">
            <header className="topic-group-head">
              <h3 className="domain-h">{g.name}</h3>
              {dom && <span className="pill">peso {dom.weightPercent}%</span>}
              <span className="muted topic-group-pct">{domPct}% das questões tentadas</span>
            </header>
            <div className="bar-thin" role="img" aria-label={`${domPct}% das questões do domínio já tentadas`}>
              <span style={{ width: `${domPct}%` }} />
            </div>
            <ul className="topic-rows">
              {g.rows.map(({ topic: t, depth }) => {
                const override = t.topicId in overrides ? overrides[t.topicId]! : t.statusOverride;
                const status = override ?? t.autoStatus;
                const q = t.questions;
                const selId = `ov-${t.topicId}`;
                const tried = ratioPct(q.attempted, q.total);
                const acc = ratioPct(q.correct, q.attempts);
                return (
                  <li key={t.topicId} className="topic-row">
                    <div className="topic-name" style={{ paddingLeft: `${depth * 1.1}rem` }}>
                      <strong>{t.name}</strong>
                      <span className={`pill ${status}`}>
                        <span aria-hidden="true">{statusIcon(status)}</span> {statusLabel(status)}
                      </span>
                      <span className="muted">{override ? 'manual' : 'automático'}</span>
                    </div>
                    <div className="topic-metric">
                      <small>Questões tentadas</small>
                      <div className="bar-thin" role="img" aria-label={`${q.attempted} de ${q.total} questões tentadas`}>
                        <span style={{ width: `${tried ?? 0}%` }} />
                      </div>
                      <span>
                        {q.attempted}/{q.total}
                      </span>
                    </div>
                    <div className="topic-metric">
                      <small>Acerto</small>
                      <strong className={acc !== null && acc < 50 ? 'low' : undefined}>{pctText(acc)}</strong>
                    </div>
                    <div className="topic-metric">
                      <small>Cards maduros</small>
                      <span>
                        {t.cards.mature}/{t.cards.total}
                      </span>
                    </div>
                    <div className="topic-metric">
                      <small>Tempo</small>
                      <span>{formatDuration(t.studyMs)}</span>
                    </div>
                    <div className="topic-metric">
                      <label htmlFor={selId}>
                        <small>Situação</small>
                      </label>
                      <select id={selId} value={override ?? ''} disabled={busyId === t.topicId} onChange={(e) => onOverride(t.topicId, e.target.value)}>
                        <option value="">Automático ({statusLabel(t.autoStatus)})</option>
                        {TOPIC_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {statusLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
