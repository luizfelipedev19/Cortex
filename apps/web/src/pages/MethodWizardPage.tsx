import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { ListChecks } from 'lucide-react';
import { generatePlan } from '../api/plan';
import { updateSettings } from '../api/settings';
import { createTopic } from '../api/topics';
import { createTrack, updateTrack } from '../api/tracks';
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
      if (examDate && topics.length > 0) {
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
      <div className="page stack">
        <h1>
          <ListChecks size={26} strokeWidth={1.75} aria-hidden="true" /> Seu método está pronto
        </h1>
        <p className="success" role="status">
          Criamos a trilha “{done.trackName}”{done.topics > 0 ? ` com ${done.topics} ${done.topics === 1 ? 'tema' : 'temas'}` : ''}, definimos sua meta em {formatMinutes(done.minutes)} por dia
          {done.planItems !== null ? ` e montamos ${done.planItems} tarefas no cronograma` : ''}.
        </p>
        <section className="panel stack" aria-labelledby="routine-title">
          <h2 id="routine-title">Sua rotina de {formatMinutes(done.minutes)} por dia</h2>
          <ul className="routine">
            {done.method.routine.map((p) => (
              <li key={p.label}>
                <span>{formatMinutes(p.minutes)}</span>
                <Link to={p.to}>{p.label}</Link>
              </li>
            ))}
          </ul>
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
    <form className="page stack" onSubmit={(e) => void submit(e)}>
      <h1>
        <ListChecks size={26} strokeWidth={1.75} aria-hidden="true" /> Monte seu método
      </h1>
      <p className="muted">Responda quatro perguntas e o Cortexo cria a trilha, a meta diária e uma rotina de estudo. Sem IA, tudo por regras.</p>

      <label htmlFor="mw-name">O que você vai estudar?</label>
      <input id="mw-name" required maxLength={120} placeholder="Ex.: AWS Cloud Practitioner, concurso do TRT, Banco de dados" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="mw-topics">Temas (um por linha, opcional)</label>
      <textarea id="mw-topics" rows={4} placeholder={'Modelagem de dados\nÍndices e EXPLAIN\nTransações'} value={topicsText} onChange={(e) => setTopicsText(e.target.value)} />
      <p className="muted">Com temas e data de prova, o cronograma é montado na hora. Sem eles, você adiciona depois em Trilhas.</p>

      <div className="filters">
        <div>
          <label htmlFor="mw-date">Data da prova ou meta (opcional)</label>
          <input id="mw-date" type="date" min={dayKey(new Date(Date.now() + DAY_MS))} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="mw-min">Tempo por dia</label>
          <select id="mw-min" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {MINUTES.map((m) => (
              <option key={m} value={m}>
                {formatMinutes(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset>
        <legend>Dias de estudo</legend>
        <div className="plan-weekdays">
          {WEEKDAYS.map((w, i) => (
            <label key={w} className="check">
              <input type="checkbox" checked={days.includes(i)} onChange={(e) => setDays((p) => (e.target.checked ? [...p, i] : p.filter((d) => d !== i)))} />
              {w}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="panel stack" aria-labelledby="preview-title">
        <h2 id="preview-title">Prévia da sua rotina diária</h2>
        <ul className="routine">
          {method.routine.map((p) => (
            <li key={p.label}>
              <span>{formatMinutes(p.minutes)}</span>
              {p.label}
            </li>
          ))}
        </ul>
      </section>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary lg" disabled={busy || name.trim().length < 2 || days.length === 0}>
          {busy ? (step ?? 'Montando…') : 'Montar meu método'}
        </button>
      </div>
    </form>
  );
}
