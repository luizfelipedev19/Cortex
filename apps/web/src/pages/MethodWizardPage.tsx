import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { ListChecks } from 'lucide-react';
import { generatePlan } from '../api/plan';
import { updateSettings } from '../api/settings';
import { createTopic } from '../api/topics';
import { createTrack, updateTrack } from '../api/tracks';
import { Mascot } from '../components/Mascot';
import { errorText } from '../hooks/useLoad';
import { dayKey, formatMinutes } from '../lib/calendar';
import { buildMethod } from '../lib/method';
import type { Method } from '../lib/method';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MINUTES = [20, 30, 45, 60, 90, 120, 180];
const DAY_MS = 86_400_000;

interface Done {
  trackName: string;
  topics: number;
  planItems: number | null;
  method: Method;
  minutes: number;
}

function RoutineList({ method }: { method: Method }) {
  return (
    <ul className="routine">
      {method.routine.map((p, i) => (
        <li key={p.label}>
          <i className="mw-dot" data-i={i} aria-hidden="true" />
          <span>{formatMinutes(p.minutes)}</span>
          <Link to={p.to}>{p.label}</Link>
        </li>
      ))}
    </ul>
  );
}

function RoutineBar({ method }: { method: Method }) {
  return (
    <div className="mw-bar" role="img" aria-label={method.routine.map((p) => `${p.label}: ${formatMinutes(p.minutes)}`).join('; ')}>
      {method.routine.map((p, i) => (
        <span key={p.label} data-i={i} style={{ flexGrow: p.minutes }} />
      ))}
    </div>
  );
}

/** Assistente de método (sem IA): a pessoa diz o que estuda, a data e o tempo; o Cortexo cria a trilha, a meta e a rotina. */
export function MethodWizardPage() {
  const [name, setName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [topicsText, setTopicsText] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const topics = [...new Set(topicsText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].slice(0, 60);
  const daysToExam = examDate ? Math.round((Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${dayKey(new Date())}T00:00:00Z`)) / DAY_MS) : null;
  const method = buildMethod({ minutes, daysToExam });
  const willPlan = Boolean(examDate) && topics.length > 0;
  const dateNote =
    daysToExam === null ? 'Sem data de prova, o foco é construir constância.' : daysToExam <= 0 ? 'Escolha uma data futura.' : `Faltam ${daysToExam} ${daysToExam === 1 ? 'dia' : 'dias'} para a data escolhida.`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setStep('Criando a trilha…');
      const track = await createTrack({ name: name.trim() });
      if (examDate) await updateTrack(track.id, { examDate });
      for (const [i, t] of topics.entries()) {
        setStep(`Criando os temas (${i + 1} de ${topics.length})…`);
        await createTopic({ trackId: track.id, name: t });
      }
      setStep('Definindo a meta diária…');
      await updateSettings({ dailyStudyGoalMin: minutes });
      let planItems: number | null = null;
      if (willPlan) {
        setStep('Montando o cronograma…');
        planItems = (await generatePlan(track.id, { dailyMinutes: minutes, weekdays: days })).items.length;
      }
      setDone({ trackName: track.name, topics: topics.length, planItems, method, minutes });
    } catch (err) {
      setError(`${errorText(err)} O que já foi criado continua em Trilhas de estudo.`);
    } finally {
      setBusy(false);
      setStep(null);
    }
  }

  if (done) {
    return (
      <div className="page page-wide stack mw">
        <header className="mw-head">
          <Mascot mood="cheer" size={84} />
          <div>
            <h1>
              <ListChecks size={26} strokeWidth={1.75} aria-hidden="true" /> Seu método está pronto
            </h1>
            <p className="success" role="status">
              Criamos a trilha “{done.trackName}”{done.topics > 0 ? ` com ${done.topics} ${done.topics === 1 ? 'tema' : 'temas'}` : ''}, definimos sua meta em {formatMinutes(done.minutes)} por dia
              {done.planItems !== null ? ` e montamos ${done.planItems} tarefas no cronograma` : ''}.
            </p>
          </div>
        </header>
        <section className="panel stack" aria-labelledby="routine-title">
          <h2 id="routine-title">Sua rotina de {formatMinutes(done.minutes)} por dia</h2>
          <RoutineBar method={done.method} />
          <RoutineList method={done.method} />
          <ul>
            {done.method.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
        <div className="actions">
          <Link to="/session" className="button primary">
            Estudar agora
          </Link>
          <Link to="/plan" className="button">
            Ver o cronograma
          </Link>
          <Link to="/notes/new" className="button">
            Criar a primeira nota
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className="page page-wide stack mw" onSubmit={(e) => void submit(e)}>
      <header className="mw-head">
        <Mascot size={84} />
        <div>
          <h1>
            <ListChecks size={26} strokeWidth={1.75} aria-hidden="true" /> Monte seu método
          </h1>
          <p className="muted">Quatro respostas e o Cortexo cria a trilha, a meta diária e a rotina. Sem IA, tudo por regras.</p>
        </div>
      </header>

      <div className="mw-grid">
        <div className="mw-steps">
          <section className="mw-step" aria-labelledby="mw-s1">
            <span className="mw-num" aria-hidden="true">
              1
            </span>
            <div className="stack">
              <h2 id="mw-s1">O que você vai estudar?</h2>
              <input id="mw-name" aria-labelledby="mw-s1" required maxLength={120} placeholder="Ex.: AWS Cloud Practitioner, concurso do TRT, Banco de dados" value={name} onChange={(e) => setName(e.target.value)} />
              <label htmlFor="mw-topics">Temas, um por linha (opcional)</label>
              <textarea id="mw-topics" rows={4} placeholder={'Modelagem de dados\nÍndices e EXPLAIN\nTransações'} value={topicsText} onChange={(e) => setTopicsText(e.target.value)} />
              <p className="muted">{topics.length > 0 ? `${topics.length} ${topics.length === 1 ? 'tema' : 'temas'} na lista.` : 'Sem temas, você adiciona depois em Trilhas.'}</p>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="mw-s2">
            <span className="mw-num" aria-hidden="true">
              2
            </span>
            <div className="stack">
              <h2 id="mw-s2">Quando é a prova ou a meta?</h2>
              <input id="mw-date" aria-labelledby="mw-s2" type="date" min={dayKey(new Date(Date.now() + DAY_MS))} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
              <p className="muted">{dateNote} É opcional, mas com a data o cronograma é montado na hora.</p>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="mw-s3">
            <span className="mw-num" aria-hidden="true">
              3
            </span>
            <div className="stack">
              <h2 id="mw-s3">Quanto tempo por dia?</h2>
              <div className="chips" role="radiogroup" aria-labelledby="mw-s3">
                {MINUTES.map((m) => (
                  <label key={m} className="chip">
                    <input type="radio" name="mw-min" className="sr-only" checked={minutes === m} onChange={() => setMinutes(m)} />
                    <span>{formatMinutes(m)}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="mw-s4">
            <span className="mw-num" aria-hidden="true">
              4
            </span>
            <div className="stack">
              <h2 id="mw-s4">Em quais dias você estuda?</h2>
              <div className="chips" role="group" aria-labelledby="mw-s4">
                {WEEKDAYS.map((w, i) => (
                  <label key={w} className="chip">
                    <input type="checkbox" className="sr-only" checked={days.includes(i)} onChange={(e) => setDays((p) => (e.target.checked ? [...p, i] : p.filter((d) => d !== i)))} />
                    <span>{w}</span>
                  </label>
                ))}
              </div>
              <div className="actions">
                <button type="button" className="sm" onClick={() => setDays([1, 2, 3, 4, 5])}>
                  Segunda a sexta
                </button>
                <button type="button" className="sm" onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])}>
                  Todos os dias
                </button>
              </div>
            </div>
          </section>
        </div>

        <aside className="mw-side panel stack" aria-labelledby="preview-title">
          <h2 id="preview-title">Sua rotina de {formatMinutes(minutes)} por dia</h2>
          <RoutineBar method={method} />
          <RoutineList method={method} />
          <p className="muted mw-tip">{method.tips[0]}</p>
          <hr />
          <p className="muted">
            Vamos criar: 1 trilha{topics.length > 0 ? `, ${topics.length} ${topics.length === 1 ? 'tema' : 'temas'}` : ''}, a meta de {formatMinutes(minutes)} por dia{willPlan ? ' e o cronograma até a data' : ''}.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary lg" disabled={busy || name.trim().length < 2 || days.length === 0}>
            {busy ? (step ?? 'Montando…') : 'Montar meu método'}
          </button>
        </aside>
      </div>
    </form>
  );
}
