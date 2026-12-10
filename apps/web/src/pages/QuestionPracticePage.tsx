import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { AttemptResult, CreateAttempt, QuestionDetail } from '@cortex/shared';
import { ApiError } from '../api/client';
import { getPractice, getQuestion, listAttempts, postAttempt } from '../api/questions';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { errorText, useLoad } from '../hooks/useLoad';
import {
  afterFailure,
  buildAttemptBody,
  canSubmitChoice,
  formatMs,
  isTextTarget,
  keyToOptionIndex,
  prepareSend,
  toggleSelection,
} from './practiceLogic';
import { QUESTION_TYPE_LABEL } from './questionLabels';
import { shuffle } from './shuffle';
import { Loading } from '../components/Loading';
import { loadQueue, queuePosition } from '../lib/trainQueue';
import { Mascot } from '../components/Mascot';
import { ErrorNotebook } from '../components/ErrorNotebook';
import { WhyWrong } from '../components/WhyWrong';
import { XpPop } from '../components/XpPop';
import { XP } from '@cortex/shared';

interface Pending {
  key: string;
  body: CreateAttempt;
}

function History({ id, refreshKey }: { id: string; refreshKey: string }) {
  const [page, setPage] = useState(1);
  const detail = useLoad((s) => getQuestion(id, s), [id, refreshKey]);
  const attempts = useLoad((s) => listAttempts(id, page, s), [id, page, refreshKey]);
  const stats = detail.data?.stats;
  const totalPages = attempts.data
    ? Math.max(1, Math.ceil(attempts.data.total / attempts.data.pageSize))
    : 1;

  return (
    <section className="panel stack" aria-labelledby="hist-title">
      <h2 id="hist-title">Histórico</h2>
      {stats && (
        <dl className="counters" aria-label="Resumo">
          <div>
            <dt>Tentativas</dt>
            <dd>{stats.attempts}</dd>
          </div>
          <div>
            <dt>Acertos</dt>
            <dd>{stats.correct}</dd>
          </div>
          <div>
            <dt>Taxa de acerto</dt>
            <dd>{stats.attempts ? `${Math.round((stats.correct / stats.attempts) * 100)}%` : '—'}</dd>
          </div>
        </dl>
      )}
      {attempts.error !== null && (
        <div className="error" role="alert">
          {errorText(attempts.error)} <button onClick={attempts.reload}>Tentar de novo</button>
        </div>
      )}
      {attempts.data && attempts.data.items.length === 0 && (
        <p className="muted">Nenhuma tentativa ainda.</p>
      )}
      {attempts.data && attempts.data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table" aria-busy={attempts.loading}>
            <caption className="sr-only">Tentativas, da mais recente para a mais antiga</caption>
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Resultado</th>
                <th scope="col">Tempo</th>
                <th scope="col">Versão</th>
              </tr>
            </thead>
            <tbody>
              {attempts.data.items.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.answeredAt).toLocaleString('pt-BR')}</td>
                  <td>{a.isCorrect ? '✓ Acertou' : '✗ Errou'}</td>
                  <td>{formatMs(a.responseMs)}</td>
                  <td>
                    {a.outdated ? (
                      <span className="chip" title="A questão foi editada depois desta tentativa">
                        versão antiga
                      </span>
                    ) : (
                      'atual'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && (
        <nav className="pager" aria-label="Paginação do histórico">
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

export function QuestionPracticePage() {
  const { id = '' } = useParams();
  const practice = useLoad((s) => getPractice(id, s), [id]);
  const q = practice.data;
  const train = queuePosition(loadQueue(), id);

  const [round, setRound] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [revealed, setRevealed] = useState<QuestionDetail | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [xpGain, setXpGain] = useState({ n: 0, tick: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const attemptId = useRef('');
  const shownAt = useRef(Date.now());
  const pending = useRef<Pending | null>(null);
  const busy = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);

  // A ordem embaralhada vale por exibição: muda ao recarregar a questão ou ao tentar de novo.
  const options = useMemo(() => {
    if (!q) return [];
    return q.type === 'true_false' ? q.options : shuffle(q.options);
  }, [q, round]);

  // Cada exibição é uma tentativa nova: novo attemptId e cronômetro zerado.
  useEffect(() => {
    attemptId.current = crypto.randomUUID();
    shownAt.current = Date.now();
    pending.current = null;
    setSelected([]);
    setText('');
    setRevealed(null);
    setResult(null);
    setError(null);
  }, [q, round]);

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  async function send(key: string, build: () => CreateAttempt) {
    if (!q || busy.current) return;
    const slot = prepareSend(
      { attemptId: attemptId.current, pendingKey: pending.current?.key ?? null },
      key,
      crypto.randomUUID(),
    );
    attemptId.current = slot.attemptId;
    // Mesma escolha pendente (retry) reaproveita o corpo; outra escolha reconstrói com o id novo.
    if (!pending.current || pending.current.key !== key) pending.current = { key, body: build() };
    busy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await postAttempt(q.id, pending.current.body);
      setResult(res);
      setXpGain({ n: XP.attempt + (res.attempt.isCorrect ? XP.correct : 0), tick: xpGain.tick + 1 });
      setNotice(null);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const after = afterFailure(
        { attemptId: attemptId.current, pendingKey: key },
        status,
        crypto.randomUUID(),
      );
      attemptId.current = after.attemptId;
      if (after.pendingKey === null) pending.current = null;
      if (err instanceof ApiError && err.status === 409 && err.error === 'question_changed') {
        setNotice('A questão foi editada; recarregamos.');
        practice.reload();
      } else {
        setError(err);
      }
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  function submitChoice() {
    if (!q || !canSubmitChoice(q.type, selected, q.selectCount)) return;
    const ids = [...selected].sort();
    void send(ids.join(','), () =>
      buildAttemptBody({
        attemptId: attemptId.current,
        version: q.version,
        type: q.type,
        selectedOptionIds: ids,
        startedAt: shownAt.current,
        now: Date.now(),
      }),
    );
  }

  function assess(correct: boolean) {
    if (!q) return;
    void send(`essay:${correct}`, () =>
      buildAttemptBody({
        attemptId: attemptId.current,
        version: q.version,
        type: 'essay',
        textAnswer: text,
        selfAssessment: correct,
        startedAt: shownAt.current,
        now: Date.now(),
      }),
    );
  }

  async function reveal() {
    if (!q) return;
    setError(null);
    try {
      const d = await getQuestion(q.id);
      if (d.version !== q.version) {
        setNotice('A questão foi editada; recarregamos.');
        practice.reload();
      } else setRevealed(d);
    } catch (err) {
      setError(err);
    }
  }

  function toggle(optionId: string) {
    if (!q || result || submitting) return;
    setNotice(null);
    setSelected((s) => toggleSelection(s, optionId, q.type, q.selectCount));
  }

  const live = useRef({ options, toggle, submitChoice });
  live.current = { options, toggle, submitChoice };
  const active = !!q && q.type !== 'essay' && !result && !submitting && !practice.loading;
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || !activeRef.current || isTextTarget(e.target)) return;
      const { options: opts, toggle: tg, submitChoice: submit } = live.current;
      const idx = keyToOptionIndex(e.key, opts.length);
      if (idx !== null) {
        e.preventDefault();
        tg(opts[idx]!.id);
      } else if (e.key === 'Enter') {
        // Enter num botão/link já o ativa; tratar aqui duplicaria o envio.
        if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
        e.preventDefault();
        submit();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!q) {
    if (practice.error !== null) {
      return (
        <div className="page stack">
          <h1>Praticar</h1>
          <p className="error" role="alert">
            {errorText(practice.error)}
          </p>
          <div className="actions">
            <button type="button" onClick={practice.reload}>
              Tentar de novo
            </button>
            <Link to="/questions" className="button">
              Voltar à lista
            </Link>
          </div>
        </div>
      );
    }
    return (
      <Loading />
    );
  }

  const isEssay = q.type === 'essay';
  const correctIds = new Set(result?.correction.correctOptionIds ?? []);
  const multiple = q.type === 'multiple';
  const atCap = multiple && q.selectCount !== null && selected.length >= q.selectCount;

  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Praticar</h1>
        {train && <span className="chip">Treino {train.index + 1} de {train.total}</span>}
        <span className="chip">{QUESTION_TYPE_LABEL[q.type]}</span>
        <XpPop amount={xpGain.n} tick={xpGain.tick} />
      </div>

      {notice && (
        <p className="warning" role="status">
          {notice}
        </p>
      )}

      <div className="panel stack">
        <LazyMarkdown source={q.statementMd} />

        {isEssay ? (
          <div className="stack">
            <label htmlFor="essay-answer">Sua resposta (opcional, só para você)</label>
            <textarea
              id="essay-answer"
              rows={6}
              maxLength={20000}
              value={text}
              readOnly={!!revealed || !!result}
              onChange={(e) => {
                setText(e.target.value);
                if (pending.current) {
                  pending.current = null;
                  attemptId.current = crypto.randomUUID();
                }
              }}
            />
          </div>
        ) : (
          <fieldset className="practice-options" disabled={!!result}>
            <legend>
              {multiple && q.selectCount !== null
                ? `Selecione ${q.selectCount}`
                : q.type === 'true_false'
                  ? 'Verdadeiro ou falso?'
                  : 'Selecione uma opção'}
            </legend>
            <ul>
              {options.map((o, i) => {
                const checked = selected.includes(o.id);
                const state = result
                  ? checked
                    ? correctIds.has(o.id)
                      ? 'ok'
                      : 'bad'
                    : correctIds.has(o.id)
                      ? 'missed'
                      : ''
                  : '';
                return (
                  <li key={o.id} className={`practice-option ${state}`}>
                    <label>
                      <input
                        type={multiple ? 'checkbox' : 'radio'}
                        name="answer"
                        checked={checked}
                        disabled={submitting || (multiple && atCap && !checked)}
                        onChange={() => toggle(o.id)}
                      />
                      <span className="practice-option-body">
                        <LazyMarkdown source={o.textMd} />
                      </span>
                      {i < 9 && !result && <kbd aria-hidden="true">{i + 1}</kbd>}
                    </label>
                    {state === 'ok' && <strong className="practice-badge">✓ Sua resposta: correta</strong>}
                    {state === 'bad' && <strong className="practice-badge">✗ Sua resposta: errada</strong>}
                    {state === 'missed' && (
                      <strong className="practice-badge">✓ Era correta (você não marcou)</strong>
                    )}
                  </li>
                );
              })}
            </ul>
            {multiple && q.selectCount !== null && !result && (
              <p className="muted" aria-live="polite">
                {selected.length} de {q.selectCount} selecionadas
              </p>
            )}
          </fieldset>
        )}
      </div>

      {(error ?? practice.error) !== null && (
        <div className="error" role="alert">
          {errorText(error ?? practice.error)}
        </div>
      )}

      {!result && !isEssay && (
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={submitting || practice.loading || !canSubmitChoice(q.type, selected, q.selectCount)}
            onClick={submitChoice}
          >
            {submitting ? 'Enviando…' : 'Responder'} <kbd aria-hidden="true">Enter</kbd>
          </button>
        </div>
      )}

      {!result && isEssay && !revealed && (
        <div className="actions">
          <button type="button" className="primary" onClick={() => void reveal()}>
            Revelar resposta
          </button>
        </div>
      )}

      {!result && isEssay && revealed && (
        <>
          <div className="panel stack">
            <h2>Resposta modelo</h2>
            <LazyMarkdown source={revealed.answerMd ?? ''} />
            {revealed.explanationMd && (
              <>
                <h2>Explicação</h2>
                <LazyMarkdown source={revealed.explanationMd} />
              </>
            )}
          </div>
          <div className="actions" role="group" aria-label="Como foi?">
            <button type="button" className="primary" disabled={submitting} onClick={() => assess(true)}>
              Acertei
            </button>
            <button type="button" disabled={submitting} onClick={() => assess(false)}>
              Errei
            </button>
          </div>
        </>
      )}

      {result && (
        <div className="stack" ref={resultRef} tabIndex={-1}>
          <div className="result-row">
            <Mascot mood={result.correction.isCorrect ? 'cheer' : 'oops'} size={64} />
            <p
              className={`practice-result ${result.correction.isCorrect ? 'ok' : 'bad'}`}
              role="status"
            >
              {result.correction.isCorrect ? '✓ Você acertou! Mandou bem.' : '✗ Você errou, mas é assim que se aprende.'}
            </p>
          </div>
          {result.errorCardCreated && (
            <p className="muted" role="status">
              Criamos um card com esta questão para você revisar depois. <Link to="/review">Revisar agora</Link>
            </p>
          )}
          {!result.correction.isCorrect && (
            <WhyWrong
              key={result.attempt.id}
              questionId={q.id}
              answer={{ ...(selected.length ? { selectedOptionIds: selected } : {}), ...(text.trim() ? { textAnswer: text } : {}) }}
            />
          )}
          {!result.correction.isCorrect && (
            <ErrorNotebook
              key={`nb-${result.attempt.id}`}
              statementMd={q.statementMd}
              topicId={q.topicId}
              correctText={
                q.options
                  .filter((o) => result.correction.correctOptionIds.includes(o.id))
                  .map((o) => o.textMd)
                  .join('; ') || (result.correction.answerMd ?? '')
              }
            />
          )}
          {isEssay && result.correction.answerMd && (
            <div className="panel stack">
              <h2>Resposta modelo</h2>
              <LazyMarkdown source={result.correction.answerMd} />
            </div>
          )}
          {result.correction.explanationMd && (
            <div className="panel stack">
              <h2>Explicação</h2>
              <LazyMarkdown source={result.correction.explanationMd} />
            </div>
          )}
          <div className="actions">
            <button type="button" className="primary" onClick={() => setRound((r) => r + 1)}>
              Tentar de novo
            </button>
            {train && (
              <Link to={train.next ? `/questions/${train.next}/practice` : '/'} className="button primary">
                {train.next ? 'Próxima questão' : 'Concluir treino'}
              </Link>
            )}
            <Link to={`/questions/${q.id}/edit`} className="button">
              Editar
            </Link>
            <Link to="/questions" className="button">
              Voltar à lista
            </Link>
          </div>
        </div>
      )}

      <History key={q.id} id={q.id} refreshKey={result?.attempt.id ?? ''} />
    </div>
  );
}
