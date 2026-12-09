import { useEffect } from 'react';
import { Link } from 'react-router';
import { CircleCheck, Circle } from 'lucide-react';
import type { DashboardToday } from '@cortex/shared';
import { fireConfetti } from '../lib/confetti';

interface Mission {
  label: string;
  done: number;
  goal: number;
  to: string;
}

export function missionsFor(d: DashboardToday): Mission[] {
  return [
    { label: 'Revisar 10 cards', done: d.reviewsToday, goal: 10, to: '/review' },
    { label: 'Responder 5 questões', done: d.attemptsToday, goal: 5, to: '/questions/practice' },
    { label: 'Estudar 20 minutos', done: Math.floor(d.studiedMs / 60_000), goal: 20, to: '/session' },
  ];
}

/** Marca na máquina o dia em que a comemoração já aconteceu, para não repetir a cada visita. */
function celebrateOnce(key: string) {
  try {
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
  } catch {
    /* sem armazenamento: comemora mesmo assim */
  }
  fireConfetti(140);
}

export function DailyMissions({ data }: { data: DashboardToday }) {
  const missions = missionsFor(data);
  const doneCount = missions.filter((m) => m.done >= m.goal).length;
  const all = doneCount === missions.length;

  useEffect(() => {
    if (all) celebrateOnce(`cortex.missions.${data.day}`);
  }, [all, data.day]);

  return (
    <section className="missions" aria-labelledby="missions-title">
      <div className="missions-head">
        <h2 id="missions-title">Missões do dia</h2>
        <span className={all ? 'pill ok' : 'pill'}>
          {all ? 'Todas cumpridas! +bônus de orgulho' : `${doneCount}/${missions.length}`}
        </span>
      </div>
      <ul>
        {missions.map((m) => {
          const ok = m.done >= m.goal;
          const pct = Math.min(100, Math.round((m.done / m.goal) * 100));
          return (
            <li key={m.label} className={ok ? 'mission done' : 'mission'}>
              {ok ? <CircleCheck size={22} aria-hidden="true" /> : <Circle size={22} aria-hidden="true" />}
              <div className="mission-body">
                <Link to={m.to}>{m.label}</Link>
                <div className="xp-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={m.label}>
                  <span style={{ width: `${pct}%` }} />
                </div>
              </div>
              <span className="mission-count">
                {Math.min(m.done, m.goal)}/{m.goal}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
