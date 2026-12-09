import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { AnswerBody } from '@cortex/shared';
import { ApiError } from '../api/client';
import { getQueue, answerItem } from '../api/review';
import { CardFace } from '../components/CardFace';
import { errorText, useLoad } from '../hooks/useLoad';
import { isFieldTarget, keyToAction } from './reviewKeys';
import { Loading } from '../components/Loading';
import { XpPop } from '../components/XpPop';
import { XP } from '@cortex/shared';

type Rating = AnswerBody['rating'];

const BUTTONS: { key: string; label: string; rating: Rating; className: string }[] = [
  { key: '1', label: 'Errei', rating: 1, className: 'rate-again' },
  { key: '2', label: 'Difícil', rating: 3, className: 'rate-hard' },
  { key: '3', label: 'Bom', rating: 4, className: 'rate-good' },
  { key: '4', label: 'Fácil', rating: 5, className: 'rate-easy' },
];

interface Delta {
  due: number;
  new: number;
  done: number;
}

export function ReviewPage() {
  const queue = useLoad((s) => getQueue(50, s), []);
  const items = queue.data?.items ?? [];
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [turn, setTurn] = useState<'out' | 'in' | null>(null);
  const turning = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [answerError, setAnswerError] = useState<unknown>(null);
  const [delta, setDelta] = useState<Delta>({ due: 0, new: 0, done: 0 });
  const shownAt = useRef(Date.now());
  const pending = useRef<{ rating: Rating; responseMs: number } | null>(null);
  const busy = useRef(false);
  const ratingGroup = useRef<HTMLDivElement>(null);

  // O botão "Mostrar resposta" some ao virar; leva o foco ao grupo de notas. Não vai num botão:
  // o keyup do Espaço que virou o card ativaria a nota "Errei".
  useEffect(() => {
    if (flipped) ratingGroup.current?.focus();
  }, [flipped]);

  // Novo lote: recomeça do primeiro item e zera os ajustes locais dos contadores.
  // Feito durante o render (não em useEffect) para não haver um frame com `pos` antigo sobre itens novos.
  const [batch, setBatch] = useState(queue.data);
  if (batch !== queue.data) {
    setBatch(queue.data);
    setPos(0);
    setFlipped(false);
    setDelta({ due: 0, new: 0, done: 0 });
  }

  const current = items[pos];
  const currentId = current?.itemId;
  useEffect(() => {
    shownAt.current = Date.now();
  }, [currentId]);

  // Gira o card: encolhe de lado, troca o conteúdo e abre de volta (pulado com "reduzir movimento").
  function flip() {
    if (flipped || turning.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setFlipped(true);
      return;
    }
    turning.current = true;
    setTurn('out');
    window.setTimeout(() => {
      setFlipped(true);
      setTurn('in');
      window.setTimeout(() => {
        setTurn(null);
        turning.current = false;
      }, 260);
    }, 140);
  }

  function advance() {
    setFlipped(false);
    setAnswerError(null);
    pending.current = null;
    setPos(pos + 1);
    if (pos + 1 >= items.length) queue.reload();
  }

  const [xpTick, setXpTick] = useState(0);

  async function submit(rating: Rating, responseMs: number) {
    if (!current || busy.current) return;
    busy.current = true;
    pending.current = { rating, responseMs };
    setSubmitting(true);
    setAnswerError(null);
    try {
      await answerItem(current.itemId, { rating, responseMs });
      setXpTick((n) => n + 1);
      setDelta((d) => ({
        due: d.due + (current.state === 'review' ? 1 : 0),
        new: d.new + (current.state === 'new' ? 1 : 0),
        done: d.done + 1,
      }));
      advance();
    } catch (err) {
      // 409 (já respondido / não vence hoje) e 404 (card excluído em outra aba): repetir não adianta.
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) advance();
      else setAnswerError(err);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  function rate(rating: Rating) {
    void submit(rating, Math.min(3_600_000, Date.now() - shownAt.current));
  }

  const handlers = useRef({ flip: () => {}, rate });
  handlers.current = { flip, rate };
  const state = useRef({ flipped, active: false });
  state.current = { flipped, active: !!current && !submitting && answerError === null };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { flipped: f, active } = state.current;
      if (!active) return;
      const action = keyToAction(e.key, f, isFieldTarget(e.target));
      if (!action) return;
      e.preventDefault();
      if (action.kind === 'flip') handlers.current.flip();
      else handlers.current.rate(action.rating);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const counts = queue.data?.counts;
  const header = counts && (
    <dl className="counters" aria-label="Contadores do dia">
      <div>
        <dt>Revisões pendentes</dt>
        <dd>{Math.max(0, counts.due - delta.due)}</dd>
      </div>
      <div>
        <dt>Novos pendentes</dt>
        <dd>{Math.max(0, counts.new - delta.new)}</dd>
      </div>
      <div>
        <dt>Revisões hoje</dt>
        <dd>
          {counts.doneReview + delta.due}/{counts.reviewLimit}
        </dd>
      </div>
      <div>
        <dt>Novos hoje</dt>
        <dd>
          {counts.doneNew + delta.new}/{counts.newLimit}
        </dd>
      </div>
    </dl>
  );

  if (!current) {
    if (queue.error !== null) {
      return (
        <div className="page stack">
          <h1>Revisar</h1>
          <p className="error" role="alert">
            {errorText(queue.error)}
          </p>
          <div className="actions">
            <button type="button" onClick={queue.reload}>
              Tentar de novo
            </button>
          </div>
        </div>
      );
    }
    if (queue.loading || !queue.data) {
      return (
        <Loading />
      );
    }
    return (
      <div className="page stack">
        <h1>Tudo revisado hoje</h1>
        {header}
        <p className="muted">Não há mais cards pendentes. Volte amanhã ou crie novos cards.</p>
        <div className="actions">
          <Link to="/cards/new" className="button">
            Novo card
          </Link>
          <Link to="/" className="button primary">
            Voltar ao início
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page stack review">
      <h1 className="sr-only">Revisar</h1>
      {header}
      <p className="muted" aria-live="polite">
        Card {pos + 1} de {items.length} neste lote
      </p>
      <div className="xp-pop-slot">
        <XpPop amount={XP.review} tick={xpTick} />
      </div>
      <div className="panel review-card" key={current.itemId} data-turn={turn ?? undefined}>
        <CardFace
          type={current.type}
          variant={current.variant}
          frontMd={current.frontMd}
          backMd={current.backMd}
          showBack={flipped}
        />
      </div>
      {answerError !== null && (
        <div className="error" role="alert">
          {errorText(answerError)}{' '}
          <button
            type="button"
            onClick={() => pending.current && void submit(pending.current.rating, pending.current.responseMs)}
          >
            Tentar de novo
          </button>{' '}
          <button type="button" onClick={advance}>
            Pular este card
          </button>
        </div>
      )}
      {flipped ? (
        <div className="rate-buttons" role="group" aria-label="Como foi?" tabIndex={-1} ref={ratingGroup}>
          {BUTTONS.map((b) => (
            <button
              key={b.key}
              type="button"
              className={b.className}
              disabled={submitting}
              onClick={() => rate(b.rating)}
            >
              {b.label}
              <kbd>{b.key}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="primary flip-button" onClick={flip}>
          Mostrar resposta <kbd>Espaço</kbd>
        </button>
      )}
    </div>
  );
}
