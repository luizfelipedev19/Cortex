import { useState } from 'react';
import { Link } from 'react-router';
import { Circle, CircleCheck, X } from 'lucide-react';
import { listCards } from '../api/cards';
import { listNotes } from '../api/notes';
import { listPlan } from '../api/plan';
import { listTracks } from '../api/tracks';
import { useAuth } from '../auth/AuthContext';
import { useLoad } from '../hooks/useLoad';
import { dayKey } from '../lib/calendar';
import { Mascot } from './Mascot';

const DISMISS_KEY = 'cortex.onboarding.dismissed';

interface Step {
  id: string;
  title: string;
  hint: string;
  to: string;
  cta: string;
  done: boolean;
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Primeiros passos para contas novas: some quando tudo está feito ou quando a pessoa dispensa. */
export function Onboarding() {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(dismissed);
  const { data } = useLoad(
    async (signal) => {
      const today = dayKey(new Date());
      const far = dayKey(new Date(Date.now() + 400 * 86_400_000));
      const [tracks, notes, cards, plan] = await Promise.all([
        listTracks(signal),
        listNotes({ pageSize: 1 }, signal),
        listCards({ pageSize: 1 }, signal),
        listPlan({ from: today, to: far }, signal),
      ]);
      return { tracks: tracks.items, notes: notes.total, cards: cards.total, plan: plan.length };
    },
    [],
  );

  if (hidden || !data) return null;

  const steps: Step[] = [
    {
      id: 'track',
      title: 'Crie sua trilha de estudo',
      hint: 'Ex.: AWS Cloud Practitioner, concurso, faculdade.',
      to: '/tracks',
      cta: 'Criar trilha',
      done: data.tracks.length > 0,
    },
    {
      id: 'exam',
      title: 'Informe a data da prova',
      hint: 'É ela que dá o ritmo do seu cronograma.',
      to: '/tracks',
      cta: 'Definir data',
      done: data.tracks.some((t) => t.examDate),
    },
    {
      id: 'note',
      title: 'Guarde sua primeira anotação',
      hint: 'Escreva ou importe um Word ou PDF.',
      to: '/docs/import',
      cta: 'Importar',
      done: data.notes > 0,
    },
    {
      id: 'card',
      title: 'Crie seu primeiro flashcard',
      hint: 'Selecione um trecho da nota e transforme em card.',
      to: '/cards/new',
      cta: 'Novo card',
      done: data.cards > 0,
    },
    {
      id: 'plan',
      title: 'Gere seu cronograma',
      hint: 'O Cortexo distribui os temas até a prova.',
      to: '/plan',
      cta: 'Gerar',
      done: data.plan > 0,
    },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  const pct = Math.round((done / steps.length) * 100);

  return (
    <section className="onboarding" aria-labelledby="onb-title">
      <div className="onboarding-head">
        <Mascot mood={done === 0 ? 'happy' : 'cheer'} size={96} />
        <div style={{ flex: 1, minWidth: '14rem' }}>
          <h2 id="onb-title">
            {done === 0 ? `Bem-vindo, ${user?.displayName.split(' ')[0] ?? ''}! Vamos começar?` : 'Você está indo bem!'}
          </h2>
          <p className="muted">
            {done} de {steps.length} passos concluídos. Próximo: <strong>{next.title.toLowerCase()}</strong>.
          </p>
          <div
            className="exam-bar"
            role="progressbar"
            aria-label="Primeiros passos"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            style={{ marginTop: '0.75rem' }}
          >
            <div className="exam-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Dispensar os primeiros passos"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, '1');
            } catch {
              /* sem armazenamento: some só nesta visita */
            }
            setHidden(true);
          }}
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <ol className="onboarding-steps">
        {steps.map((s) => (
          <li key={s.id} data-done={s.done}>
            {s.done ? (
              <CircleCheck size={22} strokeWidth={1.75} aria-label="Feito" />
            ) : (
              <Circle size={22} strokeWidth={1.75} aria-label="Pendente" />
            )}
            <span className="onboarding-title">
              {s.title}
              {!s.done && <span className="muted"> · {s.hint}</span>}
            </span>
            {!s.done && (
              <Link to={s.to} className={s.id === next.id ? 'button primary' : 'button'}>
                {s.cta}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
