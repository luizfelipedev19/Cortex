import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Difficulty, ExamMode, ExamPlan } from '@cortex/shared';
import { ApiError } from '../api/client';
import { createExam, listExams, previewExam } from '../api/exams';
import type { CreateExamBody } from '../api/exams';
import { listTracks } from '../api/tracks';
import { TopicPicker } from '../components/TopicPicker';
import { errorText, useLoad } from '../hooks/useLoad';
import { planWarningText, toTimeLimitS } from './examLogic';
import { DIFFICULTY_LABEL } from './questionLabels';
import { Loading } from '../components/Loading';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const DEFAULT_COUNT = '20';

function PlanView({ plan }: { plan: ExamPlan }) {
  const nameOf = (id: string | undefined) =>
    plan.perDomain.find((d) => d.domainId === id)?.name ?? null;
  return (
    <section className="panel stack" aria-labelledby="plan-h">
      <h2 id="plan-h">Plano do simulado</h2>
      <dl className="counters">
        <div>
          <dt>Disponíveis</dt>
          <dd>{plan.available}</dd>
        </div>
        <div>
          <dt>Pedidas</dt>
          <dd>{plan.requested}</dd>
        </div>
        <div>
          <dt>Selecionadas</dt>
          <dd>{plan.total}</dd>
        </div>
      </dl>
      {plan.warnings.map((w, i) => (
        <p key={i} className="warning" role="status">
          <span aria-hidden="true">⚠ </span>
          {planWarningText(w, nameOf(w.domainId))}
        </p>
      ))}
      {plan.perDomain.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Distribuição das questões por domínio</caption>
            <thead>
              <tr>
                <th scope="col">Domínio</th>
                <th scope="col">Peso</th>
                <th scope="col">Pedidas</th>
                <th scope="col">Alocadas</th>
                <th scope="col">Disponíveis</th>
              </tr>
            </thead>
            <tbody>
              {plan.perDomain.map((d) => (
                <tr key={d.domainId ?? 'none'}>
                  <td className="wrap">{d.name ?? 'Sem domínio'}</td>
                  <td>{d.weightPercent}%</td>
                  <td>{d.requested}</td>
                  <td>{d.allocated}</td>
                  <td>{d.available}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ExamNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tracksLoad = useLoad(listTracks, []);
  const tracks = tracksLoad.data?.items ?? [];

  const [trackPick, setTrackPick] = useState(params.get('trackId') ?? '');
  const [mode, setMode] = useState<ExamMode>('blueprint');
  // null = usa o default da trilha; digitar passa a valer o texto.
  const [countInput, setCountInput] = useState<string | null>(null);
  const [minutesInput, setMinutesInput] = useState<string | null>(null);
  const [difficulties, setDifficulties] = useState<Difficulty[]>(DIFFICULTIES);
  const [topicIds, setTopicIds] = useState<string[]>([]);

  const track = tracks.find((t) => t.id === trackPick) ?? tracks[0] ?? null;
  const count =
    countInput ?? (track?.examQuestionCount != null ? String(track.examQuestionCount) : DEFAULT_COUNT);
  const minutes =
    minutesInput ??
    (track?.examTimeLimitS != null ? String(Math.round(track.examTimeLimitS / 60)) : '');

  const countN = /^\d+$/.test(count.trim()) ? Number(count) : NaN;
  const countOk = Number.isInteger(countN) && countN >= 1 && countN <= 200;
  const limit = toTimeLimitS(minutes);
  const limitOk = limit !== 'invalid';
  const diffOk = difficulties.length >= 1;
  const valid = !!track && countOk && limitOk && diffOk;

  const configKey = JSON.stringify([
    track?.id,
    mode,
    countN,
    limit,
    [...difficulties].sort(),
    mode === 'custom' ? [...topicIds].sort() : [],
  ]);
  // Um id por configuração: reenviar o mesmo formulário é idempotente; mudar algo gera outro.
  const examId = useMemo(() => crypto.randomUUID(), [configKey]);

  const [planState, setPlanState] = useState<{ key: string; plan: ExamPlan } | null>(null);
  const [busy, setBusy] = useState<'plan' | 'start' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  function body(): CreateExamBody | null {
    if (!valid || !track) return null;
    return {
      examId,
      trackId: track.id,
      mode,
      questionCount: countN,
      timeLimitS: limit,
      difficulties,
      ...(mode === 'custom' && topicIds.length > 0 ? { topicIds } : {}),
    };
  }

  // O plano só vale para a configuração em que foi calculado; qualquer mudança o invalida.
  const plan = planState && planState.key === configKey ? planState.plan : null;

  async function run(kind: 'plan' | 'start') {
    const b = body();
    if (!b || (kind === 'start' && !plan)) return;
    setBusy(kind);
    setError(null);
    setConflict(false);
    setCreatedId(null);
    try {
      if (kind === 'plan') {
        setPlanState({ key: configKey, plan: await previewExam(b) });
      } else {
        const res = await createExam(b);
        // O que foi criado difere do plano visto (dados mudaram no meio): mostra antes de entrar.
        if (plan && res.plan.total !== plan.total) {
          setPlanState({ key: configKey, plan: res.plan });
          setCreatedId(res.exam.id);
        } else void navigate(`/exams/${res.exam.id}`);
      }
    } catch (err) {
      setError(err);
      if (err instanceof ApiError && err.status === 409 && err.error === 'exam_in_progress') {
        setConflict(true);
        listExams({ trackId: b.trackId, status: 'active', pageSize: 1 })
          .then((p) => setActiveExamId(p.items[0]?.id ?? null))
          .catch(() => setActiveExamId(null));
      }
    } finally {
      setBusy(null);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run('start');
  }

  function toggleDifficulty(d: Difficulty) {
    setDifficulties((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  function onTrackChange(id: string) {
    setTrackPick(id);
    setCountInput(null);
    setMinutesInput(null);
    setTopicIds([]);
    setPlanState(null);
  }

  return (
    <div className="page stack">
      <p className="panel">
        Quer descrever a prova com as suas palavras? <Link to="/exams/ai">Monte um simulado com IA</Link> (você aprova o plano e as questões antes de salvar).
      </p>
      <div className="page-head">
        <h1>Novo simulado</h1>
        <Link to="/exams" className="button">
          Meus simulados
        </Link>
      </div>

      {tracksLoad.loading && !tracksLoad.data && (
        <Loading />
      )}
      {tracksLoad.error !== null && (
        <p className="error" role="alert">
          {errorText(tracksLoad.error)}
        </p>
      )}
      {tracksLoad.data && tracks.length === 0 && (
        <p className="muted">
          Nenhuma trilha ainda. Crie uma em <Link to="/tracks">Trilhas</Link> para gerar simulados.
        </p>
      )}

      {track && (
        <form className="panel stack narrow-form" onSubmit={onSubmit} noValidate>
          <label htmlFor="exam-track">Trilha</label>
          <select id="exam-track" value={track.id} onChange={(e) => onTrackChange(e.target.value)}>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <fieldset className="exam-fieldset">
            <legend>Modo</legend>
            <label className="check">
              <input
                type="radio"
                name="mode"
                checked={mode === 'blueprint'}
                onChange={() => setMode('blueprint')}
              />
              Padrão da prova (segue os pesos dos domínios)
            </label>
            <label className="check">
              <input
                type="radio"
                name="mode"
                checked={mode === 'custom'}
                onChange={() => setMode('custom')}
              />
              Personalizado (escolha os temas)
            </label>
          </fieldset>

          <label htmlFor="exam-count">Número de questões (1 a 200)</label>
          <input
            id="exam-count"
            inputMode="numeric"
            value={count}
            onChange={(e) => setCountInput(e.target.value)}
            aria-invalid={!countOk}
            aria-describedby={countOk ? undefined : 'exam-count-err'}
          />
          {!countOk && (
            <p id="exam-count-err" className="error" role="alert">
              Informe um número inteiro de 1 a 200.
            </p>
          )}

          <label htmlFor="exam-minutes">Tempo limite em minutos (vazio = sem limite)</label>
          <input
            id="exam-minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutesInput(e.target.value)}
            aria-invalid={!limitOk}
            aria-describedby={limitOk ? undefined : 'exam-minutes-err'}
          />
          {!limitOk && (
            <p id="exam-minutes-err" className="error" role="alert">
              Informe um número inteiro de minutos entre 1 e 360, ou deixe vazio.
            </p>
          )}

          <fieldset className="exam-fieldset">
            <legend>Dificuldades</legend>
            {DIFFICULTIES.map((d) => (
              <label key={d} className="check">
                <input
                  type="checkbox"
                  checked={difficulties.includes(d)}
                  onChange={() => toggleDifficulty(d)}
                />
                {DIFFICULTY_LABEL[d]}
              </label>
            ))}
            {!diffOk && (
              <p className="error" role="alert">
                Escolha ao menos uma dificuldade.
              </p>
            )}
          </fieldset>

          {mode === 'custom' && (
            <>
              <TopicPicker idPrefix="exam-topics" value={topicIds} onChange={setTopicIds} />
              <p className="muted">
                Escolha temas da trilha selecionada. Sem temas, entram todas as questões da trilha.
              </p>
            </>
          )}

          <div className="actions">
            <button type="button" disabled={!valid || busy !== null} onClick={() => void run('plan')}>
              {busy === 'plan' ? 'Calculando…' : 'Ver plano'}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!valid || !plan || busy !== null || createdId !== null}
              aria-describedby={plan ? undefined : 'exam-plan-hint'}
            >
              {busy === 'start' ? 'Iniciando…' : 'Iniciar simulado'}
            </button>
          </div>
          {!plan && (
            <p id="exam-plan-hint" className="muted">
              Veja o plano primeiro.
            </p>
          )}
        </form>
      )}

      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)}
          {conflict && (
            <>
              {' '}
              <Link to={activeExamId ? `/exams/${activeExamId}` : '/exams'}>
                Continuar o simulado em andamento
              </Link>
            </>
          )}
        </div>
      )}

      {createdId && (
        <p className="warning" role="status">
          O simulado foi criado com um plano diferente do visto antes (veja abaixo).{' '}
          <Link to={`/exams/${createdId}`}>Abrir o simulado</Link>
        </p>
      )}
      {plan && <PlanView plan={plan} />}
      {planState && !plan && (
        <p className="muted" role="status">
          A configuração mudou. Clique em “Ver plano” para recalcular e poder iniciar.
        </p>
      )}
    </div>
  );
}
