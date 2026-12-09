import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { ExamCardsResult } from '@cortex/shared';
import { ApiError } from '../api/client';
import { createExamCards, getExamQuestion, getExamResult } from '../api/exams';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { Mascot } from '../components/Mascot';
import { fireConfetti } from '../lib/confetti';
import { errorText, useLoad } from '../hooks/useLoad';
import { cardsResultText } from './examLogic';
import { QUESTION_TYPE_LABEL } from './questionLabels';

const pct = (v: number) => `${Math.round(v * 100)}%`;

function ItemReview({ examId, position }: { examId: string; position: number }) {
  const { data: q, error, loading } = useLoad((s) => getExamQuestion(examId, position, s), [examId, position]);
  if (loading && !q)
    return (
      <p className="status" role="status">
        Carregando questão…
      </p>
    );
  if (error !== null)
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  if (!q) return null;
  const correct = new Set(q.revealed ? q.correction.correctOptionIds : []);
  const chosen = new Set(q.selectedOptionIds);
  return (
    <div className="stack">
      {q.changed && (
        <p className="warning" role="status">
          ✎ Questão editada depois do simulado começar. A correção usou a versão original.
        </p>
      )}
      {q.deleted && (
        <p className="warning" role="status">
          Esta questão foi excluída, mas continua valendo neste simulado.
        </p>
      )}
      <LazyMarkdown source={q.statementMd} />
      <ul className="practice-options-list">
        {q.options.map((o) => {
          const isCorrect = correct.has(o.id);
          const isChosen = chosen.has(o.id);
          const state = isChosen ? (isCorrect ? 'ok' : 'bad') : isCorrect ? 'missed' : '';
          return (
            <li key={o.id} className={`practice-option ${state}`}>
              <LazyMarkdown source={o.textMd} />
              {isChosen && (
                <strong className="practice-badge">
                  {isCorrect ? '✓ Sua resposta: correta' : '✗ Sua resposta: errada'}
                </strong>
              )}
              {!isChosen && isCorrect && (
                <strong className="practice-badge">✓ Resposta correta (você não marcou)</strong>
              )}
            </li>
          );
        })}
      </ul>
      {q.selectedOptionIds.length === 0 && <p className="muted">Você não respondeu esta questão.</p>}
      {q.revealed && q.correction.explanationMd && (
        <div className="stack">
          <h3>Explicação</h3>
          <LazyMarkdown source={q.correction.explanationMd} />
        </div>
      )}
    </div>
  );
}

export function ExamResultPage() {
  const { id = '' } = useParams();
  const { data, error, loading, reload } = useLoad((s) => getExamResult(id, s), [id]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [cards, setCards] = useState<ExamCardsResult | null>(null);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passed = data?.score.passed === true;
  // Comemora uma vez ao abrir um resultado aprovado.
  useEffect(() => {
    if (passed) fireConfetti(140);
  }, [passed, id]);
  // Itens too_long continuam com cardId null no servidor; lembrar deles evita reabilitar o botão em vão.
  const [tooLong, setTooLong] = useState<ReadonlySet<number>>(new Set());

  if (error !== null) {
    const notFinished = error instanceof ApiError && error.error === 'exam_not_finished';
    return (
      <div className="page stack">
        <h1>Resultado do simulado</h1>
        {notFinished ? (
          <p className="warning" role="status">
            Este simulado ainda não foi finalizado.
          </p>
        ) : (
          <p className="error" role="alert">
            {errorText(error)}
          </p>
        )}
        <div className="actions">
          {notFinished && (
            <Link to={`/exams/${id}`} className="button primary">
              Continuar o simulado
            </Link>
          )}
          <Link to="/exams" className="button">
            Voltar aos simulados
          </Link>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <p className="status" role="status">
        {loading ? 'Carregando…' : ''}
      </p>
    );
  }

  const { score, byDomain, items, exam } = data;
  const wrong = items.filter((i) => !i.isCorrect);
  const pending = wrong.filter((i) => i.cardId === null);
  const actionable = pending.filter((i) => !tooLong.has(i.position));
  const cardsDisabled = busy || actionable.length === 0 || cards !== null;

  async function onCards() {
    setBusy(true);
    setCardsError(null);
    try {
      const r = await createExamCards(id);
      setCards(r);
      setTooLong(new Set(r.skipped.filter((x) => x.reason === 'too_long').map((x) => x.position)));
      reload();
    } catch (err) {
      setCardsError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function toggle(position: number) {
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(position)) next.add(position);
      return next;
    });
  }

  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Resultado do simulado</h1>
        <Link to={`/exams/new?trackId=${exam.trackId}`} className="button primary">
          Novo simulado
        </Link>
      </div>

      <section className="panel stack" aria-labelledby="score-h">
        <h2 id="score-h">Nota</h2>
        <div className="score-row">
          <Mascot mood={score.passed ? 'cheer' : 'happy'} size={88} />
          <p className="big-number" aria-label={`Nota ${score.scaled}`}>
            {score.scaled}
          </p>
        </div>
        <p className={`practice-result ${score.passed ? 'ok' : 'bad'}`} role="status">
          {score.passed ? '✓ Aprovado' : '✗ Reprovado'}
        </p>
        <p className="muted">
          Escala {score.scale.min}–{score.scale.max}; aprovação a partir de {score.scale.pass}.
          {exam.finishReason === 'time_up' && ' O simulado terminou por tempo esgotado.'}
        </p>
        <div
          className="exam-bar"
          role="img"
          aria-label={`Aproveitamento de ${pct(score.pct)}`}
        >
          <div className="exam-bar-fill" style={{ width: pct(score.pct) }} />
        </div>
        <p>
          Aproveitamento: <strong>{pct(score.pct)}</strong> ({score.earnedWeight} de {score.totalWeight}{' '}
          pontos de peso)
        </p>
      </section>

      <section className="panel stack" aria-labelledby="dom-h">
        <h2 id="dom-h">Por domínio</h2>
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Desempenho por domínio</caption>
            <thead>
              <tr>
                <th scope="col">Domínio</th>
                <th scope="col">Acertos</th>
                <th scope="col">Peso</th>
                <th scope="col">%</th>
              </tr>
            </thead>
            <tbody>
              {byDomain.map((d) => (
                <tr key={d.domainId ?? 'none'}>
                  <td className="wrap">{d.name ?? 'Sem domínio'}</td>
                  <td>
                    {d.correct}/{d.total}
                  </td>
                  <td>
                    {d.earnedWeight}/{d.totalWeight}
                  </td>
                  <td>{pct(d.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel stack" aria-labelledby="cards-h">
        <h2 id="cards-h">Flashcards das erradas</h2>
        <p className="muted">
          {wrong.length} {wrong.length === 1 ? 'questão errada ou em branco' : 'questões erradas ou em branco'}.
        </p>
        <div className="actions">
          <button type="button" disabled={cardsDisabled} onClick={() => void onCards()}>
            {busy ? 'Gerando…' : 'Gerar flashcards das erradas'}
          </button>
        </div>
        {wrong.length > 0 && pending.length === 0 && cards === null && (
          <p className="muted">Os flashcards das erradas já foram gerados.</p>
        )}
        {cards && pending.length > 0 && actionable.length === 0 && (
          <p className="muted">
            {tooLong.size} {tooLong.size === 1 ? 'item longo demais não gera' : 'itens longos demais não geram'} card;
            não há mais nada a gerar.
          </p>
        )}
        {cards && (
          <p className="success" role="status">
            {cardsResultText(cards)}{' '}
            <Link to="/cards">Ver cards</Link>
          </p>
        )}
        {cardsError && (
          <p className="error" role="alert">
            {cardsError}
          </p>
        )}
      </section>

      <section className="panel stack" aria-labelledby="items-h">
        <h2 id="items-h">Questões</h2>
        <ul className="rows">
          {items.map((it) => {
            const isOpen = open.has(it.position);
            const state = !it.answered ? '○ Em branco' : it.isCorrect ? '✓ Correta' : '✗ Errada';
            return (
              <li key={it.position} className="exam-result-item">
                <div className="row">
                  <strong>#{it.position + 1}</strong>
                  <span className="chip">{state}</span>
                  {it.flagged && <span className="chip">⚑ Marcada</span>}
                  <span className="chip">{QUESTION_TYPE_LABEL[it.type]}</span>
                  {it.domainName && <span className="chip">{it.domainName}</span>}
                </div>
                <p className="card-preview">{it.preview}</p>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? 'Ocultar' : 'Ver'} questão ${it.position + 1}`}
                  onClick={() => toggle(it.position)}
                >
                  {isOpen ? 'Ocultar questão' : 'Ver questão'}
                </button>
                {isOpen && <ItemReview examId={id} position={it.position} />}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
