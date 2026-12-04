import { Link } from 'react-router';
import { listPlan } from '../api/plan';
import { PlanTaskList } from './PlanTaskList';
import { errorText, useLoad } from '../hooks/useLoad';
import { dayKey } from '../lib/calendar';

/** Tarefas do cronograma de hoje (todas as trilhas), com marcação direta na home. */
export function TodayPlan() {
  const today = dayKey(new Date());
  const { data, error, reload } = useLoad((s) => listPlan({ from: today, to: today }, s), [today]);

  if (error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  if (!data) return null;
  const done = data.filter((i) => i.doneAt !== null).length;

  return (
    <section className="stack" aria-labelledby="plan-today-title">
      <h2 id="plan-today-title">
        Cronograma de hoje
        {data.length > 0 && (
          <span className="muted plan-progress">
            {done} de {data.length} feitas
          </span>
        )}
      </h2>
      {data.length === 0 ? (
        <p className="muted">
          Nada planejado para hoje. <Link to="/plan">Montar cronograma</Link>
        </p>
      ) : (
        <>
          <PlanTaskList items={data} onChange={reload} />
          <Link to="/plan">Ver calendário completo</Link>
        </>
      )}
    </section>
  );
}
