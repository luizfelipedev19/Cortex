import {
  CircleCheck,
  Flame,
  NotebookText,
  Plus,
  Target,
  Timer,
  Hourglass,
} from 'lucide-react';
import { Link } from 'react-router';
import { getDashboardToday } from '../api/dashboard';
import { useAuth } from '../auth/AuthContext';
import { DailyMissions } from '../components/DailyMissions';
import { HomeHero } from '../components/HomeHero';
import { CatTeaser } from '../components/CatTeaser';
import { WeeklyDiagnosis } from '../components/WeeklyDiagnosis';
import { Onboarding } from '../components/Onboarding';
import { OverdueBanner } from '../components/OverdueBanner';
import { TodayPlan } from '../components/TodayPlan';
import { WeeklySummary } from '../components/WeeklySummary';
import { WelcomePopup } from '../components/WelcomePopup';
import { errorText, useLoad } from '../hooks/useLoad';
import { formatDuration, goalProgress } from './progressLogic';
import { Loading } from '../components/Loading';

const RING_R = 54;
const RING_LEN = 2 * Math.PI * RING_R;

function formatStudied(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 3600) {
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    return `${mm}:${String(totalSec % 60).padStart(2, '0')}`;
  }
  return `${Math.floor(totalSec / 3600)} h ${Math.floor((totalSec % 3600) / 60)} min`;
}

/** Anel do dia; o preenchimento anima uma vez ao montar (CSS, respeita reduced-motion). */
function Ring({ pct, number, caption }: { pct: number; number: string; caption: string }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = RING_LEN * (1 - clamped / 100);
  return (
    <div className="ring" role="img" aria-label={`${number}. ${caption}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="ring-track" cx="60" cy="60" r={RING_R} />
        <circle
          className="ring-fill"
          cx="60"
          cy="60"
          r={RING_R}
          style={{ '--ring-len': RING_LEN, '--ring-off': offset } as React.CSSProperties}
        />
      </svg>
      <div className="ring-center" aria-hidden="true">
        <span className="ring-number">{number}</span>
        <span className="ring-caption">{caption}</span>
      </div>
    </div>
  );
}

function GoalBlock({ goal }: { goal: { targetMin: number; doneMs: number } }) {
  const pct = goalProgress(goal.doneMs, goal.targetMin);
  return (
    <section className="goal" aria-labelledby="goal-title">
      <h2 id="goal-title">Meta diária de estudo</h2>
      {pct === null ? (
        <p className="muted">
          Você ainda não definiu uma meta. <Link to="/settings">Definir meta</Link>
        </p>
      ) : (
        <>
          <p className="goal-head">
            <span>
              {Math.floor(goal.doneMs / 60_000)} de {goal.targetMin} min
            </span>
            {pct >= 100 && <span className="pill ok">Meta cumprida</span>}
          </p>
          <div
            className="exam-bar"
            role="progressbar"
            aria-label="Progresso da meta diária"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-valuetext={`${pct}% da meta (${formatDuration(goal.doneMs)})`}
          >
            <div className="exam-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        </>
      )}
    </section>
  );
}

const QUICK = [
  { to: '/notes/new', label: 'Nova nota', icon: NotebookText },
  { to: '/cards/new', label: 'Novo card', icon: Plus },
  { to: '/train', label: 'Treinar pontos fracos', icon: Target },
  { to: '/exams/new', label: 'Novo simulado', icon: Timer },
  { to: '/study', label: 'Registrar estudo', icon: Hourglass },
];

export function HomePage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad(getDashboardToday, []);

  let ring: { pct: number; number: string; caption: string } | null = null;
  if (data) {
    const { targetMin, doneMs } = data.studyGoal;
    if (targetMin > 0) {
      const min = Math.floor(doneMs / 60_000);
      ring = {
        pct: goalProgress(doneMs, targetMin) ?? 0,
        number: String(min),
        caption: `de ${targetMin} min de estudo`,
      };
    } else {
      const done = data.reviewsToday;
      const total = done + data.pending.total;
      ring = {
        pct: total === 0 ? 0 : (done / total) * 100,
        number: String(done),
        caption: total === 0 ? 'Nenhum card pendente' : `de ${total} cards hoje`,
      };
    }
  }

  return (
    <div className="page page-wide stack">
      <WelcomePopup name={user?.displayName ?? ''} />
      <HomeHero
        streak={data?.streak}
        xp={data?.xp}
        goalPct={data ? goalProgress(data.studyGoal.doneMs, data.studyGoal.targetMin) : undefined}
      />

      <Onboarding />
      <OverdueBanner onMoved={reload} />

      {loading && !data && (
        <Loading />
      )}
      {error !== null && (
        <div className="error" role="alert">
          {errorText(error)} <button onClick={reload}>Tentar de novo</button>
        </div>
      )}

      {data && ring && (
        <div className="home-grid">
          <div className="home-main">
          <section className="today" aria-labelledby="today-title">
            <Ring {...ring} />
            <div className="today-body">
              <div className="stack">
                <h2 id="today-title">
                  {data.pending.total === 0
                    ? 'Nada para revisar agora'
                    : `${data.pending.total} ${data.pending.total === 1 ? 'card pendente' : 'cards pendentes'} hoje`}
                </h2>
                <p className="muted">
                  {data.pending.total === 0
                    ? 'Você ainda não tem cards pendentes. Crie o primeiro a partir de uma nota.'
                    : `${data.pending.review} para revisar e ${data.pending.new} novos.`}
                </p>
                <div className="today-cta">
                  <Link to="/session" className="button primary lg">
                    Estudar agora
                  </Link>
                  {data.pending.total === 0 ? (
                    <button type="button" className="lg" disabled>
                      Revisar 0 cards
                    </button>
                  ) : (
                    <Link to="/review" className="button lg">
                      Revisar {data.pending.total} {data.pending.total === 1 ? 'card' : 'cards'}
                    </Link>
                  )}
                  {data.studyGoal.targetMin > 0 &&
                    goalProgress(data.studyGoal.doneMs, data.studyGoal.targetMin)! >= 100 && (
                      <span className="pill ok">
                        <CircleCheck size={14} strokeWidth={2} aria-hidden="true" />
                        Meta cumprida
                      </span>
                    )}
                </div>
              </div>
              <dl className="figures" aria-label="Resumo do dia">
                <div className="figure">
                  <dt>Sequência</dt>
                  <dd>
                    <Flame size={20} strokeWidth={1.75} aria-hidden="true" />
                    {data.streak} {data.streak === 1 ? 'dia' : 'dias'}
                  </dd>
                </div>
                <div className="figure">
                  <dt>Tempo estudado</dt>
                  <dd>{formatStudied(data.studiedMs)}</dd>
                </div>
                <div className="figure">
                  <dt>Revisões hoje</dt>
                  <dd>{data.reviewsToday}</dd>
                </div>
              </dl>
            </div>
          </section>

          <DailyMissions data={data} />
          <TodayPlan />
          <section aria-labelledby="quick-title" className="stack">
            <h2 id="quick-title">Atalhos</h2>
            <ul className="tiles tiles-sm">
              {QUICK.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link to={to} className="tile tile-row">
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          </div>
          <aside className="home-side" aria-label="Resumo e dicas">
            <WeeklyDiagnosis />
            <WeeklySummary />
            <CatTeaser xp={data.xp} />
            {/* Com meta definida o anel já mostra o progresso; aqui só o convite para definir uma. */}
            {data.studyGoal.targetMin === 0 && <GoalBlock goal={data.studyGoal} />}
          </aside>
        </div>
      )}

    </div>
  );
}
