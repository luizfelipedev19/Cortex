import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import type { CreateStudySession, StudySession, Track } from '@cortex/shared';
import { createStudySession, deleteStudySession, listStudySessions } from '../api/studySessions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { useTopicNames } from '../hooks/useTopicNames';
import {
  formatDuration,
  formatStopwatch,
  parseLocalDateTime,
  sessionErrorText,
  sessionInputToBody,
  toLocalDateTimeValue,
} from './progressLogic';

const STORAGE_KEY = 'cortex.studyTimer';

interface TimerState {
  id: string;
  startedAt: number;
  accMs: number;
  runningSince: number | null;
  trackId: string;
  topicId: string;
}

const elapsedOf = (t: TimerState, now: number) => t.accMs + (t.runningSince === null ? 0 : Math.max(0, now - t.runningSince));

function loadTimer(): TimerState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<TimerState>;
    if (
      typeof v.id === 'string' &&
      typeof v.trackId === 'string' &&
      typeof v.topicId === 'string' &&
      typeof v.startedAt === 'number' &&
      typeof v.accMs === 'number' &&
      (v.runningSince === null || typeof v.runningSince === 'number')
    ) {
      return v as TimerState;
    }
  } catch {
    // localStorage indisponível ou JSON corrompido: começa sem cronômetro.
  }
  return null;
}

function saveTimer(t: TimerState | null) {
  try {
    if (t) localStorage.setItem(STORAGE_KEY, JSON.stringify(t));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem persistência: o cronômetro continua funcionando só nesta aba.
  }
}

function TopicSelect({
  id,
  label,
  trackId,
  value,
  onChange,
  emptyLabel,
  disabled,
}: {
  id: string;
  label: string;
  trackId: string;
  value: string;
  onChange: (v: string) => void;
  emptyLabel: string;
  disabled?: boolean;
}) {
  const { data } = useLoad((s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })), [trackId]);
  const rows = flattenTopics(data?.items ?? []);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled || !trackId} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {rows.map(({ topic, depth }) => (
          <option key={topic.id} value={topic.id}>
            {'— '.repeat(depth)}
            {topic.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function TrackSelect({
  id,
  tracks,
  value,
  onChange,
  emptyLabel,
  disabled,
}: {
  id: string;
  tracks: Track[];
  value: string;
  onChange: (v: string) => void;
  emptyLabel: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id}>Trilha</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {tracks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function StopwatchPanel({ tracks, onSaved }: { tracks: Track[]; onSaved: () => void }) {
  const [timer, setTimer] = useState<TimerState | null>(loadTimer);
  const [now, setNow] = useState(() => Date.now());
  const [trackId, setTrackId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [message, setMessage] = useState<{ kind: 'error' | 'warning' | 'success'; text: string } | null>(null);
  // Sessão já parada cujo envio falhou; reenviar usa o mesmo id e é idempotente no servidor.
  const [pending, setPending] = useState<CreateStudySession | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => saveTimer(timer), [timer]);
  const running = timer?.runningSince != null;
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [running]);

  const effTrack = timer?.trackId ?? trackId;
  const effTopic = timer ? timer.topicId : topicId;

  function onStart() {
    if (!trackId) {
      setMessage({ kind: 'error', text: sessionErrorText('no_track') });
      return;
    }
    const t = Date.now();
    setNow(t);
    setMessage(null);
    setTimer({ id: crypto.randomUUID(), startedAt: t, accMs: 0, runningSince: t, trackId, topicId });
  }

  function onPause() {
    if (!timer || timer.runningSince === null) return;
    const t = Date.now();
    setNow(t);
    setTimer({ ...timer, accMs: elapsedOf(timer, t), runningSince: null });
  }

  function onResume() {
    if (!timer) return;
    const t = Date.now();
    setNow(t);
    setTimer({ ...timer, runningSince: t });
  }

  async function send(body: CreateStudySession) {
    setBusy(true);
    try {
      await createStudySession(body);
      setPending(null);
      setMessage({ kind: 'success', text: `Sessão de ${formatDuration(body.durationS * 1000)} registrada.` });
      onSaved();
    } catch (err) {
      setPending(body);
      setMessage({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function onStop() {
    if (!timer) return;
    const t = Date.now();
    const durationS = Math.floor(elapsedOf(timer, t) / 1000);
    const t0 = timer;
    setTimer(null);
    if (durationS < 60) {
      setMessage({ kind: 'warning', text: 'Sessões com menos de 1 minuto não são registradas.' });
      return;
    }
    const r = sessionInputToBody(
      {
        id: t0.id,
        trackId: t0.trackId,
        topicId: t0.topicId || null,
        startedAt: new Date(t0.startedAt),
        durationS,
        note: '',
      },
      new Date(t),
    );
    if (!r.ok) {
      setMessage({ kind: 'error', text: sessionErrorText(r.error) });
      return;
    }
    await send(r.body);
  }

  return (
    <section className="panel stack" aria-labelledby="sw-h">
      <h2 id="sw-h">Cronômetro</h2>
      <div className="filters">
        <TrackSelect
          id="sw-track"
          tracks={tracks}
          value={effTrack}
          onChange={(v) => {
            setTrackId(v);
            setTopicId('');
          }}
          emptyLabel="Escolha a trilha"
          disabled={timer !== null}
        />
        <TopicSelect
          id="sw-topic"
          label="Tema (opcional)"
          trackId={effTrack}
          value={effTopic}
          onChange={setTopicId}
          emptyLabel="Sem tema"
          disabled={timer !== null}
        />
      </div>
      <p className="big-number sw-time" role="timer" aria-label="Tempo da sessão">
        {formatStopwatch(timer ? elapsedOf(timer, now) : 0)}
      </p>
      {timer && (
        <p className="muted" role="status">
          {running ? 'Cronômetro em andamento.' : 'Cronômetro pausado.'}
        </p>
      )}
      <div className="actions">
        {!timer && (
          <button type="button" className="primary" onClick={onStart} disabled={busy}>
            Iniciar
          </button>
        )}
        {timer && running && (
          <button type="button" onClick={onPause}>
            Pausar
          </button>
        )}
        {timer && !running && (
          <button type="button" onClick={onResume}>
            Retomar
          </button>
        )}
        {timer && (
          <button type="button" className="primary" onClick={() => void onStop()} disabled={busy}>
            Parar e registrar
          </button>
        )}
      </div>
      {pending && (
        <div className="actions">
          <button type="button" disabled={busy} onClick={() => void send(pending)}>
            Tentar enviar de novo
          </button>
          <button type="button" disabled={busy} onClick={() => setPending(null)}>
            Descartar
          </button>
        </div>
      )}
      {message && (
        <p
          className={message.kind === 'error' ? 'error' : message.kind === 'warning' ? 'warning' : 'success'}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

function ManualPanel({ tracks, onSaved }: { tracks: Track[]; onSaved: () => void }) {
  const [id, setId] = useState(() => crypto.randomUUID());
  const [trackId, setTrackId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [start, setStart] = useState(() => toLocalDateTimeValue(new Date()));
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(false);
    const r = sessionInputToBody(
      {
        id,
        trackId,
        topicId: topicId || null,
        startedAt: parseLocalDateTime(start),
        durationS: minutes === '' ? NaN : Number(minutes) * 60,
        note,
      },
      new Date(),
    );
    if (!r.ok) {
      setError(sessionErrorText(r.error));
      return;
    }
    setBusy(true);
    try {
      await createStudySession(r.body);
      // Novo id só depois de gravar: uma falha de rede reenvia o mesmo id sem duplicar.
      setId(crypto.randomUUID());
      setMinutes('');
      setNote('');
      setOk(true);
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel stack" aria-labelledby="man-h" onSubmit={(e) => void onSubmit(e)}>
      <h2 id="man-h">Lançamento manual</h2>
      <div className="filters">
        <TrackSelect
          id="man-track"
          tracks={tracks}
          value={trackId}
          onChange={(v) => {
            setTrackId(v);
            setTopicId('');
          }}
          emptyLabel="Escolha a trilha"
        />
        <TopicSelect
          id="man-topic"
          label="Tema (opcional)"
          trackId={trackId}
          value={topicId}
          onChange={setTopicId}
          emptyLabel="Sem tema"
        />
        <div>
          <label htmlFor="man-start">Início (data e hora)</label>
          <input
            id="man-start"
            type="datetime-local"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="man-min">Duração (minutos)</label>
          <input
            id="man-min"
            type="number"
            inputMode="decimal"
            min={1}
            max={720}
            step="any"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            required
          />
        </div>
      </div>
      <label htmlFor="man-note">Nota (opcional)</label>
      <input id="man-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p className="success" role="status">
          Sessão registrada.
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Salvando…' : 'Registrar sessão'}
      </button>
    </form>
  );
}

function SessionRow({
  s,
  trackName,
  topicName,
  busy,
  onDelete,
}: {
  s: StudySession;
  trackName: string;
  topicName: string;
  busy: boolean;
  onDelete: (s: StudySession) => void;
}) {
  return (
    <tr>
      <td>{new Date(s.startedAt).toLocaleString('pt-BR')}</td>
      <td>{formatDuration(s.durationS * 1000)}</td>
      <td className="wrap">{trackName}</td>
      <td className="wrap">{topicName}</td>
      <td className="wrap">{s.note ?? ''}</td>
      <td>
        <button type="button" className="danger" disabled={busy} onClick={() => onDelete(s)}>
          Excluir
        </button>
      </td>
    </tr>
  );
}

function SessionsList({ tracks, version }: { tracks: Track[]; version: number }) {
  const [trackId, setTrackId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const topicNames = useTopicNames();
  const { data, error, loading, reload } = useLoad(
    (s) =>
      listStudySessions(
        { trackId: trackId || undefined, topicId: topicId || undefined, from: from || undefined, to: to || undefined, page, pageSize: 20 },
        s,
      ),
    [trackId, topicId, from, to, page, version],
  );
  const trackNames = new Map(tracks.map((t) => [t.id, t.name]));
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const pageMs = (data?.items ?? []).reduce((acc, s) => acc + s.durationS * 1000, 0);

  async function onDelete(s: StudySession) {
    if (!window.confirm('Excluir esta sessão de estudo? Não dá para desfazer.')) return;
    setBusy(true);
    setActionError(null);
    try {
      await deleteStudySession(s.id);
      reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel stack" aria-labelledby="list-h">
      <h2 id="list-h">Sessões registradas</h2>
      <div className="filters">
        <TrackSelect
          id="f-track"
          tracks={tracks}
          value={trackId}
          onChange={(v) => {
            setTrackId(v);
            setTopicId('');
            setPage(1);
          }}
          emptyLabel="Todas"
        />
        <TopicSelect
          id="f-topic"
          label="Tema"
          trackId={trackId}
          value={topicId}
          onChange={(v) => {
            setTopicId(v);
            setPage(1);
          }}
          emptyLabel="Todos"
        />
        <div>
          <label htmlFor="f-from">De</label>
          <input
            id="f-from"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label htmlFor="f-to">Até</label>
          <input
            id="f-to"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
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
        <p className="status" role="status">
          Carregando…
        </p>
      )}
      {data && data.items.length === 0 && <p className="muted">Nenhuma sessão neste filtro.</p>}
      {data && data.items.length > 0 && (
        <>
          {/* A API pagina e só informa a contagem; o tempo somado é o desta página. */}
          <p className="muted" role="status">
            {data.total} {data.total === 1 ? 'sessão' : 'sessões'} no período · tempo nesta página:{' '}
            <strong>{formatDuration(pageMs)}</strong>
          </p>
          <div className="table-wrap">
            <table className="table" aria-busy={loading}>
              <caption className="sr-only">Sessões de estudo, da mais recente para a mais antiga</caption>
              <thead>
                <tr>
                  <th scope="col">Início</th>
                  <th scope="col">Duração</th>
                  <th scope="col">Trilha</th>
                  <th scope="col">Tema</th>
                  <th scope="col">Nota</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <SessionRow
                    key={s.id}
                    s={s}
                    trackName={trackNames.get(s.trackId) ?? '—'}
                    topicName={s.topicId ? (topicNames.data?.get(s.topicId) ?? '—') : '—'}
                    busy={busy}
                    onDelete={(x) => void onDelete(x)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {totalPages > 1 && (
        <nav className="pager" aria-label="Paginação das sessões">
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

export function StudySessionsPage() {
  const tracks = useLoad(listTracks, []);
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  if (tracks.loading && !tracks.data) {
    return (
      <p className="status" role="status">
        Carregando…
      </p>
    );
  }
  if (tracks.error !== null || !tracks.data) {
    return (
      <div className="page stack">
        <h1>Estudo</h1>
        <div className="error" role="alert">
          {errorText(tracks.error)} <button onClick={tracks.reload}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  const list = tracks.data.items;
  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Estudo</h1>
        <Link to="/progress" className="button">
          Ver progresso
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="muted">
          Crie uma trilha para registrar sessões. <Link to="/tracks">Ir para Trilhas</Link>
        </p>
      ) : (
        <>
          <StopwatchPanel tracks={list} onSaved={bump} />
          <ManualPanel tracks={list} onSaved={bump} />
        </>
      )}
      <SessionsList tracks={list} version={version} />
    </div>
  );
}
