import { Link } from 'react-router';
import { CircleCheck, Circle, PartyPopper } from 'lucide-react';
import { getDashboardToday } from '../api/dashboard';
import { listPlan } from '../api/plan';
import { getTrackProgress } from '../api/stats';
import { listTracks } from '../api/tracks';
import { OverdueBanner } from '../components/OverdueBanner';
import { PlanTaskList } from '../components/PlanTaskList';
import { errorText, useLoad } from '../hooks/useLoad';
import { dayKey } from '../lib/calendar';
import { buildSessionSteps, nextStep, requiredDone } from '../lib/session';
import { Loading } from '../components/Loading';

export function SessionPage() {
  const today = dayKey(new Date());
  const { data, error, loading, reload } = useLoad(async (signal) => {
    const [dash, plan, tracks] = await Promise.all([
      getDashboardToday(signal),
      listPlan({ from: today, to: today }, signal),
      listTracks(signal),
    ]);
    const trackId = plan[0]?.trackId ?? tracks.items.find((t) => t.examDate)?.id ?? tracks.items[0]?.id;
    let weak: { id: string; name: string } | null = null;
    if (trackId) {
      try {
        const p = await getTrackProgress(trackId, signal);
        const topic = p.topics.find((t) => t.topicId === p.weakTopics[0]);
        if (topic) weak = { id: topic.topicId, name: topic.name };
      } catch (err) {
        // O ponto fraco é um complemento: se falhar (ou a trilha for grande demais), a sessão segue sem ele.
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
      }
    }
    return { dash, plan, weak };
  }, [today]);

  if (loading && !data) {
    return (
      <Loading />
    );
  }
  if (error !== null || !data) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }

  const steps = buildSessionSteps({
    pendingCards: data.dash.pending.total,
    planItems: data.plan,
    weakTopic: data.weak,
    studiedMs: data.dash.studiedMs,
  });
  const next = nextStep(steps);
  const finished = requiredDone(steps);

  return (
    <div className="page stack">
      <h1>Estudar agora</h1>
      <OverdueBanner onMoved={reload} />
      <p className="muted">O roteiro de hoje, na ordem em que rende mais. Siga a próxima etapa.</p>

      {finished ? (
        <div className="panel session-done" role="status">
          <PartyPopper size={28} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Dia concluído!</strong>
            <p className="muted">Você fez tudo o que era obrigatório hoje. O resto é bônus.</p>
          </div>
        </div>
      ) : null}

      {next?.to && (
        <Link to={next.to} className="button primary lg session-cta">
          {finished ? 'Continuar: ' : 'Começar: '}
          {next.title}
        </Link>
      )}

      <ol className="session-steps">
        {steps.map((s) => (
          <li key={s.id} data-done={s.done} data-next={next?.id === s.id}>
            <div className="session-step-head">
              {s.done ? (
                <CircleCheck size={22} strokeWidth={1.75} aria-label="Feito" />
              ) : (
                <Circle size={22} strokeWidth={1.75} aria-label="Pendente" />
              )}
              <div className="session-step-text">
                <strong>{s.title}</strong>
                <span className="muted">
                  {s.detail}
                  {s.optional ? ' (opcional)' : ''}
                </span>
              </div>
              {s.to && !s.done && (
                <Link to={s.to} className="button">
                  Abrir
                </Link>
              )}
            </div>
            {s.id === 'plan' && <PlanTaskList items={data.plan.filter((i) => i.kind !== 'mock')} onChange={reload} />}
          </li>
        ))}
      </ol>
    </div>
  );
}
