import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { ExamQuestionView, ExamSession, SaveExamAnswer } from '@cortex/shared';
import { ApiError } from '../api/client';
import {
  finishExam,
  getExam,
  getExamQuestion,
  pauseExam,
  resumeExam,
  saveExamAnswer,
} from '../api/exams';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { errorText } from '../hooks/useLoad';
import {
  applySelection,
  canSelect,
  displayElapsed,
  displayRemaining,
  finishConfirmText,
  formatClock,
  keyToAction,
  navSummary,
  nextUnanswered,
} from './examLogic';
import { isTextTarget } from './practiceLogic';
import { QUESTION_TYPE_LABEL } from './questionLabels';
import { createSaveQueue } from './requestGate';
import type { SaveOutcome } from './requestGate';

interface Local {
  selected: string[];
  flagged: boolean;
}

const LOW_TIME_MS = 5 * 60_000;

export function ExamRunPage() {
  const { id = '' } = useParams();
  // key: troca de simulado reinicia fila, relógio e estado.
  return <ExamRun key={id} id={id} />;
}

function ExamRun({ id }: { id: string }) {
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [session, setSession] = useState<ExamSession | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState<unknown>(null);
  const [view, setView] = useState<ExamQuestionView | null>(null);
  const [viewError, setViewError] = useState<unknown>(null);
  const [local, setLocal] = useState<Local>({ selected: [], flagged: false });
  const [save, setSave] = useState({ pending: 0, failing: false });
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expireTick, setExpireTick] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);
  const localRef = useRef<Local>(local);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const goResult = useCallback(() => {
    void navigate(`/exams/${id}/result`, { replace: true });
  }, [navigate, id]);

  // Cada fila é por exame; a ref evita recriá-la quando os handlers mudam.
  const sendRef = useRef<(pos: number, state: SaveExamAnswer) => Promise<SaveOutcome>>(() =>
    Promise.resolve('retry'),
  );
  const [queue] = useState(() =>
    createSaveQueue<number, SaveExamAnswer>({
      send: (pos, state) => sendRef.current(pos, state),
      onStatus: setSave,
    }),
  );

  const applySession = useCallback(
    (s: ExamSession) => {
      if (s.status === 'finished') {
        queue.stop();
        goResult();
        return;
      }
      setSession(s);
      setReceivedAt(Date.now());
      setNow(Date.now());
    },
    [queue, goResult],
  );

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const s = await getExam(id, signal);
      if (!signal?.aborted) applySession(s);
    },
    [id, applySession],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    refresh(ctrl.signal).catch((e: unknown) => {
      if (!ctrl.signal.aborted) setLoadError(e);
    });
    return () => ctrl.abort();
  }, [refresh]);

  // resume() no setup: o StrictMode do dev executa cleanup+setup e a fila não pode ficar parada.
  useEffect(() => {
    queue.resume();
    return () => queue.stop();
  }, [queue]);

  sendRef.current = async (pos, state) => {
    try {
      const r = await saveExamAnswer(id, pos, state);
      setSession((prev) => (prev ? { ...prev, clock: r.clock } : prev));
      setReceivedAt(Date.now());
      return 'ok';
    } catch (err) {
      if (!(err instanceof ApiError) || err.status === 0 || err.status >= 500) return 'retry';
      if (err.status === 409 && err.error === 'exam_finished') {
        queue.stop();
        goResult();
        return 'drop';
      }
      if (err.status === 409) {
        // exam_paused / exam_not_active: o servidor mudou de estado em outro lugar.
        queue.stop();
        queue.resume();
        setNotice('O simulado mudou de estado em outro lugar. Atualizamos a tela.');
        refresh().catch(() => undefined);
        return 'drop';
      }
      setActionError(errorText(err));
      return 'drop';
    }
  };

  const status = session?.status;
  const count = session?.questionCount ?? 0;
  const position = Math.min(Math.max(0, Number(sp.get('q')) || 0), Math.max(0, count - 1));
  const running = status === 'in_progress';

  // Relógio de exibição: só interpola entre respostas do servidor.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  const remaining = session ? displayRemaining(session.clock, receivedAt, now, running) : null;
  const elapsed = session ? displayElapsed(session.clock, receivedAt, now, running) : 0;
  const expired = running && remaining !== null && remaining <= 0;

  // Tempo zerado: o servidor decide (há carência); consulta até ele finalizar.
  useEffect(() => {
    if (!expired) return;
    let cancelled = false;
    const t = setTimeout(() => {
      refresh()
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setExpireTick((x) => x + 1);
        });
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [expired, expireTick, refresh]);

  // Carrega a questão corrente (uma por vez). Em pausa o servidor recusa e o conteúdo some.
  useEffect(() => {
    if (status !== 'in_progress') {
      setView(null);
      return;
    }
    const ctrl = new AbortController();
    setView(null);
    setViewError(null);
    getExamQuestion(id, position, ctrl.signal)
      .then((v) => {
        if (ctrl.signal.aborted) return;
        if (v.revealed) {
          goResult();
          return;
        }
        const l = { selected: v.selectedOptionIds, flagged: v.flagged };
        localRef.current = l;
        setLocal(l);
        setView(v);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        if (e instanceof ApiError && e.status === 409) {
          refresh().catch(() => undefined);
        } else setViewError(e);
      });
    return () => ctrl.abort();
  }, [id, position, status, reloadTick, goResult, refresh]);

  useEffect(() => {
    if (view) headingRef.current?.focus();
  }, [view?.position]);

  const blocked = finishing || !running || !view;

  function commit(selected: string[], flagged: boolean) {
    if (!view) return;
    const l = { selected, flagged };
    localRef.current = l;
    setLocal(l);
    const pos = view.position;
    setSession((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((i) =>
              i.position === pos ? { ...i, answered: selected.length > 0, flagged } : i,
            ),
          }
        : prev,
    );
    setNotice(null);
    // Estado completo da questão, não o delta: reenviar é idempotente.
    queue.push(pos, { selectedOptionIds: selected, flagged });
  }

  function choose(optionId: string) {
    if (blocked || !view) return;
    const cur = localRef.current;
    if (!canSelect(view.type, cur.selected, view.selectCount, optionId)) return;
    commit(applySelection(view.type, cur.selected, view.selectCount, optionId), cur.flagged);
  }

  function toggleFlag() {
    if (blocked) return;
    commit(localRef.current.selected, !localRef.current.flagged);
  }

  async function settle(): Promise<boolean> {
    const ok = await queue.idle();
    if (!ok) setNotice('Não foi possível salvar sua resposta agora. Tentando de novo; aguarde.');
    return ok;
  }

  async function goTo(p: number) {
    if (!session || finishing || p < 0 || p >= count || p === position) return;
    if (!(await settle())) return;
    setNotice(null);
    setSp({ q: String(p) }, { replace: true });
  }

  function onApiAction(err: unknown) {
    if (err instanceof ApiError && err.status === 409 && err.error === 'exam_finished') {
      queue.stop();
      goResult();
      return;
    }
    setActionError(errorText(err));
    if (err instanceof ApiError && err.status === 409) refresh().catch(() => undefined);
  }

  async function onPause() {
    if (busy || finishing) return;
    setBusy(true);
    setActionError(null);
    try {
      if (!(await settle())) return;
      applySession(await pauseExam(id));
    } catch (err) {
      onApiAction(err);
    } finally {
      setBusy(false);
    }
  }

  async function onResume() {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      applySession(await resumeExam(id));
      setReloadTick((t) => t + 1);
    } catch (err) {
      onApiAction(err);
    } finally {
      setBusy(false);
    }
  }

  async function onFinish() {
    if (!session || finishing) return;
    if (!window.confirm(finishConfirmText(navSummary(session.items)))) return;
    setFinishing(true);
    setActionError(null);
    try {
      if (!(await settle())) {
        setFinishing(false);
        return;
      }
      await finishExam(id);
      queue.stop();
      goResult();
    } catch (err) {
      setFinishing(false);
      onApiAction(err);
    }
  }

  const live = useRef({ blocked, optionCount: 0, position, choose, toggleFlag, goTo, options: [] as string[] });
  live.current = {
    blocked,
    optionCount: view?.options.length ?? 0,
    position,
    choose,
    toggleFlag,
    goTo,
    options: view?.options.map((o) => o.id) ?? [],
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const L = live.current;
      const action = keyToAction(e.key, {
        optionCount: L.optionCount,
        targetIsText: isTextTarget(e.target),
        blocked: L.blocked,
        modifier: e.ctrlKey || e.metaKey || e.altKey,
      });
      if (!action) return;
      // preventDefault também impede a seta de trocar o radio focado.
      e.preventDefault();
      if (e.repeat) return;
      if (action.kind === 'prev') void L.goTo(L.position - 1);
      else if (action.kind === 'next') void L.goTo(L.position + 1);
      else if (action.kind === 'flag') L.toggleFlag();
      else {
        const optId = L.options[action.index];
        if (optId) L.choose(optId);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!session) {
    if (loadError !== null) {
      return (
        <div className="page stack">
          <h1>Simulado</h1>
          <p className="error" role="alert">
            {errorText(loadError)}
          </p>
          <div className="actions">
            <Link to="/exams" className="button">
              Voltar aos simulados
            </Link>
          </div>
        </div>
      );
    }
    return (
      <p className="status" role="status">
        Carregando…
      </p>
    );
  }

  if (session.status === 'abandoned') {
    return (
      <div className="page stack">
        <h1>Simulado</h1>
        <p className="warning" role="status">
          Este simulado foi abandonado.
        </p>
        <Link to="/exams" className="button">
          Voltar aos simulados
        </Link>
      </div>
    );
  }

  const paused = session.status === 'paused';
  const summary = navSummary(session.items);
  const nextEmpty = nextUnanswered(session.items, position);
  const multiple = view?.type === 'multiple';
  const low = remaining !== null && remaining <= LOW_TIME_MS;

  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Simulado</h1>
        <div className="exam-timer" role="timer" aria-label={remaining === null ? 'Tempo decorrido' : 'Tempo restante'}>
          <span className="muted">{remaining === null ? 'Decorrido' : 'Restante'}</span>{' '}
          <strong className={low ? 'exam-time low' : 'exam-time'}>
            {low && <span aria-hidden="true">⚠ </span>}
            {formatClock(remaining ?? elapsed)}
          </strong>
          {paused && <span className="chip">Pausado</span>}
        </div>
      </div>

      {notice && (
        <p className="warning" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}

      <div className="exam-toolbar">
        <p
          className={save.failing ? 'error exam-save' : 'muted exam-save'}
          role={save.failing ? 'alert' : 'status'}
        >
          {save.failing
            ? '✗ Erro ao salvar — tentando de novo…'
            : save.pending > 0
              ? 'Salvando…'
              : '✓ Respostas salvas'}
        </p>
        <div className="row">
          {paused ? (
            <button type="button" className="primary" disabled={busy} onClick={() => void onResume()}>
              Retomar
            </button>
          ) : (
            <button type="button" disabled={busy || finishing} onClick={() => void onPause()}>
              Pausar
            </button>
          )}
          <button
            type="button"
            className="danger"
            disabled={busy || finishing}
            onClick={() => void onFinish()}
          >
            {finishing ? 'Finalizando…' : 'Finalizar'}
          </button>
        </div>
      </div>

      {paused ? (
        <div className="panel stack" role="status">
          <h2>Simulado pausado — o tempo está parado</h2>
          <p className="muted">
            As questões ficam ocultas durante a pausa. Retome para continuar de onde parou.
          </p>
        </div>
      ) : (
        <>
          <div className="panel stack">
            <div className="page-head">
              <h2 ref={headingRef} tabIndex={-1}>
                Questão {position + 1} de {count}
              </h2>
              {view && <span className="chip">{QUESTION_TYPE_LABEL[view.type]}</span>}
            </div>

            {viewError !== null && (
              <div className="error" role="alert">
                {errorText(viewError)}{' '}
                <button type="button" onClick={() => setReloadTick((t) => t + 1)}>
                  Tentar de novo
                </button>
              </div>
            )}
            {!view && viewError === null && (
              <p className="status" role="status">
                Carregando questão…
              </p>
            )}
            {view && (
              <>
                {view.changed && (
                  <p className="warning" role="status">
                    ✎ Questão editada durante o simulado. A correção usará a versão original.
                  </p>
                )}
                {view.deleted && (
                  <p className="warning" role="status">
                    Esta questão foi excluída, mas continua valendo neste simulado.
                  </p>
                )}
                <LazyMarkdown source={view.statementMd} />
                <fieldset className="practice-options" disabled={finishing}>
                  <legend>
                    {multiple && view.selectCount !== null
                      ? `Selecione ${view.selectCount}`
                      : view.type === 'true_false'
                        ? 'Verdadeiro ou falso?'
                        : 'Selecione uma opção'}
                  </legend>
                  <ul>
                    {view.options.map((o, i) => {
                      const checked = local.selected.includes(o.id);
                      return (
                        <li key={o.id} className="practice-option">
                          <label>
                            <input
                              type={multiple ? 'checkbox' : 'radio'}
                              name="answer"
                              checked={checked}
                              disabled={
                                multiple && !checked && !canSelect(view.type, local.selected, view.selectCount, o.id)
                              }
                              onChange={() => choose(o.id)}
                            />
                            <span className="practice-option-body">
                              <LazyMarkdown source={o.textMd} />
                            </span>
                            {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  {multiple && view.selectCount !== null && (
                    <p className="muted" aria-live="polite">
                      {local.selected.length} de {view.selectCount} selecionadas
                    </p>
                  )}
                </fieldset>
                <div className="actions">
                  <button
                    type="button"
                    aria-pressed={local.flagged}
                    disabled={finishing}
                    onClick={toggleFlag}
                  >
                    {local.flagged ? '⚑ Marcada para revisar' : '⚐ Marcar para revisar'}{' '}
                    <kbd aria-hidden="true">M</kbd>
                  </button>
                  {local.selected.length > 0 && (
                    <button
                      type="button"
                      disabled={finishing}
                      onClick={() => commit([], localRef.current.flagged)}
                    >
                      Limpar resposta
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="exam-nav">
            <button type="button" disabled={position <= 0 || finishing} onClick={() => void goTo(position - 1)}>
              ← Anterior
            </button>
            <button
              type="button"
              disabled={nextEmpty === null || finishing}
              onClick={() => nextEmpty !== null && void goTo(nextEmpty)}
            >
              Próxima em branco
            </button>
            <button
              type="button"
              disabled={position >= count - 1 || finishing}
              onClick={() => void goTo(position + 1)}
            >
              Próxima →
            </button>
          </div>

          <nav className="panel stack" aria-label="Navegação das questões">
            <p className="muted">
              {summary.answered} respondidas · {summary.empty} em branco · {summary.flagged} marcadas
              {summary.changed > 0 && ` · ${summary.changed} alteradas`}
            </p>
            <ol className="exam-grid">
              {session.items.map((i) => {
                const label = `Questão ${i.position + 1}: ${i.answered ? 'respondida' : 'em branco'}${
                  i.flagged ? ', marcada para revisar' : ''
                }${i.changed ? ', editada durante o simulado' : ''}${i.deleted ? ', excluída' : ''}`;
                return (
                  <li key={i.position}>
                    <button
                      type="button"
                      className={`exam-cell${i.answered ? ' answered' : ''}${i.flagged ? ' flagged' : ''}`}
                      aria-label={label}
                      aria-current={i.position === position ? 'true' : undefined}
                      disabled={finishing}
                      onClick={() => void goTo(i.position)}
                    >
                      <span>{i.position + 1}</span>
                      <span aria-hidden="true" className="exam-marks">
                        {i.answered ? '✓' : '○'}
                        {i.flagged ? '⚑' : ''}
                        {i.changed || i.deleted ? '✎' : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="muted exam-legend">
              ✓ respondida · ○ em branco · ⚑ marcada · ✎ editada ou excluída
            </p>
          </nav>
        </>
      )}
    </div>
  );
}
