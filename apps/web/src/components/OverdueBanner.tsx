import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { clearOverdue, getOverdue, rescheduleOverdue } from '../api/plan';
import { errorText, useLoad } from '../hooks/useLoad';
import { formatMinutes } from '../lib/calendar';
import { dayLabel } from '../lib/calendar';

/** Avisa das tarefas do cronograma que ficaram para trás e oferece redistribuí-las nos próximos dias. */
export function OverdueBanner({ onMoved }: { onMoved?: () => void }) {
  const { data, reload } = useLoad((s) => getOverdue(s), []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await rescheduleOverdue({});
      const left = r.unplaced > 0 ? ` ${r.unplaced} não ${r.unplaced === 1 ? 'coube' : 'couberam'} antes da data da prova: aumente os minutos por dia ou a data.` : '';
      setMsg({ kind: 'ok', text: `${r.moved} ${r.moved === 1 ? 'tarefa reorganizada' : 'tarefas reorganizadas'}${r.endDate ? `, até ${dayLabel(r.endDate)}` : ''}.${left}` });
      reload();
      onMoved?.();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!window.confirm('Apagar as tarefas atrasadas de todas as trilhas? Elas saem do cronograma de vez.')) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await clearOverdue();
      setMsg({ kind: 'ok', text: `${r.removed} ${r.removed === 1 ? 'tarefa atrasada apagada' : 'tarefas atrasadas apagadas'}.` });
      reload();
      onMoved?.();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!data || (data.count === 0 && !msg)) return null;
  return (
    <section className="panel stack overdue" aria-label="Tarefas atrasadas">
      {data.count > 0 && (
        <>
          <p>
            <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" /> <strong>{data.count} {data.count === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}</strong> ({formatMinutes(data.minutes)}). Sem
            drama: o Cortexo redistribui nos próximos dias, na mesma ordem, respeitando seus dias de estudo e a data da prova.
          </p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void run()}>
              {busy ? 'Reorganizando…' : 'Reorganizar nos próximos dias'}
            </button>
            <button type="button" className="danger" disabled={busy} onClick={() => void discard()}>
              Apagar atrasadas
            </button>
          </div>
        </>
      )}
      {msg && (
        <p className={msg.kind === 'error' ? 'error' : 'success'} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
