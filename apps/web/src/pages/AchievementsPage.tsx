import { Award, Lock } from 'lucide-react';
import { getAchievements } from '../api/engagement';
import { errorText, useLoad } from '../hooks/useLoad';
import { formatMinutes } from '../lib/calendar';

const TIER_LABEL = { bronze: 'Bronze', silver: 'Prata', gold: 'Ouro' } as const;
const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' });

export function AchievementsPage() {
  const { data, error, loading } = useLoad((s) => getAchievements(s), []);

  if (loading && !data) {
    return (
      <p className="status" role="status">
        Carregando…
      </p>
    );
  }
  if (error !== null || !data) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }

  return (
    <div className="page stack page-wide">
      <h1>Conquistas</h1>
      <p className="muted">
        {data.unlocked} de {data.total} desbloqueadas. Elas aparecem sozinhas conforme você estuda.
      </p>
      <ul className="achievements">
        {data.items.map((a) => {
          const done = a.unlockedAt !== null;
          const isTime = a.code.startsWith('study_');
          const pct = Math.round((a.progress / a.target) * 100);
          return (
            <li key={a.code} data-tier={a.tier} data-done={done}>
              <span className="achievement-icon" aria-hidden="true">
                {done ? <Award size={26} strokeWidth={1.75} /> : <Lock size={22} strokeWidth={1.75} />}
              </span>
              <div className="achievement-body">
                <strong>{a.title}</strong>
                <span className="muted">{a.description}</span>
                {done ? (
                  <span className="achievement-meta">
                    {TIER_LABEL[a.tier]} · desbloqueada em {fmt.format(new Date(a.unlockedAt!))}
                  </span>
                ) : (
                  <>
                    <div
                      className="exam-bar"
                      role="progressbar"
                      aria-label={`Progresso: ${a.title}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div className="exam-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="achievement-meta">
                      {TIER_LABEL[a.tier]} ·{' '}
                      {isTime
                        ? `${formatMinutes(a.progress)} de ${formatMinutes(a.target)}`
                        : `${a.progress.toLocaleString('pt-BR')} de ${a.target.toLocaleString('pt-BR')}`}
                    </span>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
