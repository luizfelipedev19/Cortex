import { memo, useEffect, useState } from 'react';
import type { ExamSession } from '@cortex/shared';
import { clockView } from './examLogic';

/**
 * Dono do `now` que muda a cada 500 ms: isolado para que o tick re-renderize só o cronômetro,
 * não a grade nem o Markdown da questão.
 */
export function ExamTimer({
  clock,
  receivedAt,
  running,
  paused,
  onExpire,
}: {
  clock: ExamSession['clock'];
  receivedAt: number;
  running: boolean;
  paused: boolean;
  onExpire: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());

  // Relógio de exibição: só interpola entre respostas do servidor.
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running, receivedAt]);

  const v = clockView(clock, receivedAt, now, running);

  // receivedAt na dependência: se o servidor ainda não finalizou, avisa de novo a cada resposta dele.
  useEffect(() => {
    if (v.expired) onExpire();
  }, [v.expired, receivedAt, onExpire]);

  return (
    <div className="exam-timer" role="timer" aria-label={v.limited ? 'Tempo restante' : 'Tempo decorrido'}>
      <span className="muted">{v.limited ? 'Restante' : 'Decorrido'}</span>{' '}
      <strong className={v.low ? 'exam-time low' : 'exam-time'}>
        {v.low && <span aria-hidden="true">⚠ </span>}
        {v.text}
      </strong>
      {paused && <span className="chip">Pausado</span>}
    </div>
  );
}

export function navCellLabel(i: ExamSession['items'][number]): string {
  return `Questão ${i.position + 1}: ${i.answered ? 'respondida' : 'em branco'}${
    i.flagged ? ', marcada para revisar' : ''
  }${i.changed ? ', editada durante o simulado' : ''}${i.deleted ? ', excluída' : ''}`;
}

/** memo: com `items`, `position`, `disabled` e `onGo` estáveis, até 200 botões não re-renderizam à toa. */
export const NavGrid = memo(function NavGrid({
  items,
  position,
  disabled,
  onGo,
}: {
  items: ExamSession['items'];
  position: number;
  disabled: boolean;
  onGo: (position: number) => void;
}) {
  return (
    <ol className="exam-grid">
      {items.map((i) => (
        <li key={i.position}>
          <button
            type="button"
            className={`exam-cell${i.answered ? ' answered' : ''}${i.flagged ? ' flagged' : ''}`}
            aria-label={navCellLabel(i)}
            aria-current={i.position === position ? 'true' : undefined}
            disabled={disabled}
            onClick={() => onGo(i.position)}
          >
            <span>{i.position + 1}</span>
            <span aria-hidden="true" className="exam-marks">
              {i.answered ? '✓' : '○'}
              {i.flagged ? '⚑' : ''}
              {i.changed || i.deleted ? '✎' : ''}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
});
