import { useState } from 'react';
import type { PlanItem } from '@cortex/shared';
import { Trash2 } from 'lucide-react';
import { deletePlanItem, setPlanItemDone } from '../api/plan';
import { errorText } from '../hooks/useLoad';
import { formatMinutes } from '../lib/calendar';

const KIND_LABEL = { study: 'Estudo', review: 'Revisão', mock: 'Simulado' } as const;

/** Lista de tarefas do cronograma com marcação de concluído; `onChange` recarrega o chamador. */
export function PlanTaskList({ items, onChange }: { items: PlanItem[]; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null);

  async function toggle(item: PlanItem) {
    setError(null);
    try {
      await setPlanItemDone(item.id, item.doneAt === null);
      onChange();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove(item: PlanItem) {
    if (!window.confirm(`Remover a tarefa "${item.title}" do cronograma?`)) return;
    setError(null);
    try {
      await deletePlanItem(item.id);
      onChange();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ul className="plan-tasks">
        {items.map((i) => (
          <li key={i.id} data-done={i.doneAt !== null}>
            <label>
              <input type="checkbox" checked={i.doneAt !== null} onChange={() => void toggle(i)} />
              <span className="plan-title">{i.title}</span>
            </label>
            <span className={`pill plan-kind plan-kind-${i.kind}`}>{KIND_LABEL[i.kind]}</span>
            <span className="muted plan-min">{formatMinutes(i.minutes)}</span>
            <button type="button" className="icon-btn" aria-label={`Remover a tarefa ${i.title}`} title="Remover tarefa" onClick={() => void remove(i)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
