import { Link } from 'react-router';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { getWeeklySummary } from '../api/engagement';
import { errorText, useLoad } from '../hooks/useLoad';
import { formatMinutes } from '../lib/calendar';

function Delta({ now, before, format }: { now: number; before: number; format: (n: number) => string }) {
  const diff = now - before;
  if (diff === 0) {
    return (
      <span className="delta delta-flat">
        <Minus size={14} aria-hidden="true" /> igual à semana passada
      </span>
    );
  }
  const up = diff > 0;
  return (
    <span className={`delta ${up ? 'delta-up' : 'delta-down'}`}>
      {up ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
      {up ? '+' : '−'}
      {format(Math.abs(diff))} vs. semana passada
    </span>
  );
}

const minutes = (ms: number) => Math.round(ms / 60_000);
const count = (n: number) => n.toLocaleString('pt-BR');

/** Últimos 7 dias contra os 7 anteriores. */
export function WeeklySummary() {
  const { data, error } = useLoad((s) => getWeeklySummary(s), []);
  if (error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  if (!data) return null;
  const { current: c, previous: p } = data;
  const accuracy = c.attempts > 0 ? Math.round((c.correct / c.attempts) * 100) : null;
  const empty = c.studyMs === 0 && c.reviews === 0 && c.attempts === 0 && c.exams === 0;

  return (
    <section className="stack" aria-labelledby="weekly-title">
      <h2 id="weekly-title">Sua semana</h2>
      {empty && p.studyMs === 0 && p.reviews === 0 && p.attempts === 0 ? (
        <p className="muted">Nada registrado nos últimos 14 dias. Comece hoje e acompanhe sua evolução aqui.</p>
      ) : (
        <dl className="weekly">
          <div>
            <dt>Tempo estudado</dt>
            <dd>{formatMinutes(minutes(c.studyMs))}</dd>
            <Delta now={minutes(c.studyMs)} before={minutes(p.studyMs)} format={formatMinutes} />
          </div>
          <div>
            <dt>Dias estudados</dt>
            <dd>{c.activeDays} de 7</dd>
            <Delta now={c.activeDays} before={p.activeDays} format={(n) => `${n} ${n === 1 ? 'dia' : 'dias'}`} />
          </div>
          <div>
            <dt>Cards revisados</dt>
            <dd>{count(c.reviews)}</dd>
            <Delta now={c.reviews} before={p.reviews} format={count} />
          </div>
          <div>
            <dt>Questões respondidas</dt>
            <dd>
              {count(c.attempts)}
              {accuracy !== null && <span className="muted"> · {accuracy}% de acerto</span>}
            </dd>
            <Delta now={c.attempts} before={p.attempts} format={count} />
          </div>
        </dl>
      )}
      <Link to="/achievements">Ver conquistas</Link>
    </section>
  );
}
