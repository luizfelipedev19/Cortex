import { Link } from 'react-router';
import { CircleAlert, CircleCheck, Lightbulb } from 'lucide-react';
import { getDiagnosis } from '../api/engagement';
import { useLoad } from '../hooks/useLoad';

const ICON = { warn: CircleAlert, ok: CircleCheck, tip: Lightbulb } as const;

/** O que fazer nesta semana, calculado só com os seus números (sem IA): temas fracos, melhoras, constância e atraso. */
export function WeeklyDiagnosis() {
  const { data } = useLoad((s) => getDiagnosis(s), []);
  if (!data || data.actions.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="diag-title">
      <h2 id="diag-title">O que fazer agora</h2>
      <ul className="diag">
        {data.actions.map((a) => {
          const Icon = ICON[a.tone];
          return (
            <li key={a.id} data-tone={a.tone}>
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <div>
                <strong>{a.title}</strong>
                <p className="muted">{a.detail}</p>
              </div>
              <Link to={a.href} className="button sm">
                Abrir
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
