import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import type { PlanItem, Track } from '@cortex/shared';
import { getSettings } from '../api/settings';
import { clearPlan, generatePlan, listPlan } from '../api/plan';
import { listTracks } from '../api/tracks';
import { AiPlanGenerator } from '../components/AiPlanGenerator';
import { OverdueBanner } from '../components/OverdueBanner';
import { PlanTaskList } from '../components/PlanTaskList';
import { MinutesField, WeekdayChips } from '../components/StudyChips';
import { errorText, useLoad } from '../hooks/useLoad';
import { downloadText, planToIcs } from '../lib/ics';
import { dayKey, dayLabel, formatMinutes, monthGrid, monthLabel, shiftMonth } from '../lib/calendar';
import { Loading } from '../components/Loading';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function GenerateForm({ track, defaultMinutes, hasPlan, onDone }: {
  track: Track;
  defaultMinutes: number;
  hasPlan: boolean;
  onDone: () => void;
}) {
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await generatePlan(track.id, { dailyMinutes: minutes, weekdays: days });
      const notes = ['Plano gerado.'];
      if (r.skippedTopics > 0) {
        notes.push(
          `${r.skippedTopics} ${r.skippedTopics === 1 ? 'tema não coube' : 'temas não couberam'} no tempo disponível: aumente os minutos por dia ou os dias de estudo.`,
        );
      }
      if (r.needsQuestions) {
        notes.push(
          'Os simulados ainda não foram marcados: cadastre ao menos 10 questões nesta trilha e gere de novo.',
        );
      }
      setMsg({ kind: 'ok', text: notes.join(' ') });
      onDone();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!window.confirm('Remover as tarefas pendentes de hoje em diante?')) return;
    try {
      await clearPlan(track.id);
      onDone();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    }
  }

  async function clearAll() {
    if (!window.confirm('Excluir o cronograma inteiro desta trilha? Isso apaga todas as tarefas, inclusive as já concluídas e as atrasadas. A trilha e os temas continuam.')) return;
    try {
      await clearPlan(track.id, 'all');
      setMsg({ kind: 'ok', text: 'Cronograma excluído.' });
      onDone();
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    }
  }

  return (
    <form
      className="panel stack"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>{hasPlan ? 'Ajustar cronograma' : 'Gerar cronograma'}</h2>
      <MinutesField id="plan-min" value={minutes} onChange={setMinutes} />
      <WeekdayChips days={days} onChange={setDays} />
      {msg && (
        <p className={msg.kind === 'error' ? 'error' : 'status'} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
      <div className="actions">
        <button
          type="submit"
          className="primary"
          disabled={busy || days.length === 0 || minutes < 15 || minutes > 720}
        >
          {busy ? 'Gerando…' : hasPlan ? 'Regerar (mantém o que já fez)' : 'Gerar cronograma'}
        </button>
        {hasPlan && (
          <button type="button" className="danger" onClick={() => void clear()}>
            Limpar pendentes
          </button>
        )}
        <button type="button" className="danger" onClick={() => void clearAll()}>
          Excluir cronograma inteiro
        </button>
      </div>
    </form>
  );
}

export function PlanPage() {
  const tracksQ = useLoad((s) => listTracks(s), []);
  const settingsQ = useLoad((s) => getSettings(s), []);
  const tracks = tracksQ.data?.items ?? [];
  const [trackPick, setTrackPick] = useState('');
  const track: Track | undefined =
    tracks.find((t) => t.id === trackPick) ?? tracks.find((t) => t.examDate) ?? tracks[0];

  const todayKey = dayKey(new Date());
  const [cursor, setCursor] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }));
  const [selected, setSelected] = useState(todayKey);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [openManage, setOpenManage] = useState<boolean | null>(null);
  const grid = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);

  const planQ = useLoad(
    (s) =>
      track
        ? listPlan({ trackId: track.id, from: grid[0]!, to: grid[grid.length - 1]! }, s)
        : Promise.resolve<PlanItem[]>([]),
    [track?.id, grid],
  );
  const items = planQ.data ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, PlanItem[]>();
    for (const i of items) m.set(i.date, [...(m.get(i.date) ?? []), i]);
    return m;
  }, [items]);
  const dayItems = byDay.get(selected) ?? [];
  const totalMin = dayItems.reduce((n, i) => n + i.minutes, 0);

  if (tracksQ.loading && !tracksQ.data) {
    return (
      <Loading />
    );
  }
  if (tracksQ.error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(tracksQ.error)}
      </p>
    );
  }
  if (!track) {
    return (
      <div className="page stack">
        <h1>Cronograma</h1>
        <p className="muted">
          Crie uma trilha com a data da prova para montar o cronograma. <Link to="/tracks">Ir para Trilhas</Link>
        </p>
      </div>
    );
  }

  const daysLeft = track.examDate
    ? Math.round((Date.parse(`${track.examDate}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000)
    : null;

  async function exportIcs() {
    if (!track) return;
    setExportMsg(null);
    try {
      const to = track.examDate && track.examDate >= todayKey ? track.examDate : dayKey(new Date(Date.now() + 365 * 86_400_000));
      const all = await listPlan({ trackId: track.id, from: todayKey, to });
      if (all.length === 0) {
        setExportMsg('Ainda não há tarefas para exportar.');
        return;
      }
      downloadText(`cronograma-${track.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cortexo'}.ics`, 'text/calendar', planToIcs(all, track.name));
      setExportMsg(`${all.length} tarefas exportadas. Abra o arquivo para adicionar ao Google Agenda, Apple Calendário ou Outlook.`);
    } catch (err) {
      setExportMsg(errorText(err));
    }
  }

  const monthDone = items.filter((i) => i.doneAt !== null).length;
  const dayDone = dayItems.filter((i) => i.doneAt !== null).length;
  const dayPct = dayItems.length ? Math.round((dayDone / dayItems.length) * 100) : 0;
  const canGenerate = Boolean(track.examDate) && daysLeft !== null && daysLeft > 0;
  const manageOpen = openManage ?? items.length === 0;

  return (
    <div className="page page-wide stack plan-page">
      <header className="plan-head">
        <div>
          <h1>Cronograma</h1>
          {track.examDate && daysLeft !== null && daysLeft > 0 && (
            <p className="plan-countdown">
              <strong>{daysLeft}</strong> {daysLeft === 1 ? 'dia' : 'dias'} para a prova · {dayLabel(track.examDate)}
            </p>
          )}
        </div>
        <div className="actions">
          {tracks.length > 1 && (
            <div className="plan-track">
              <label htmlFor="plan-track" className="sr-only">
                Trilha
              </label>
              <select id="plan-track" value={track.id} onChange={(e) => setTrackPick(e.target.value)}>
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {items.length > 0 && (
            <button type="button" onClick={() => void exportIcs()}>
              <CalendarPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Exportar para o calendário
            </button>
          )}
        </div>
      </header>
      {exportMsg && (
        <p className="muted" role="status">
          {exportMsg}
        </p>
      )}

      <OverdueBanner onMoved={planQ.reload} />

      {!track.examDate && (
        <p className="panel muted">
          A trilha “{track.name}” ainda não tem data de prova. <Link to="/tracks">Defina a data em Trilhas</Link> para gerar o cronograma.
        </p>
      )}
      {track.examDate && !canGenerate && <p className="panel muted">A data da prova desta trilha já passou. Atualize-a em Trilhas.</p>}

      <div className="plan-grid-layout">
        <section className="plan-cal" aria-label="Calendário">
          <header className="plan-cal-head">
            <button type="button" aria-label="Mês anterior" onClick={() => setCursor((c) => shiftMonth(c.year, c.month, -1))}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <h2>{monthLabel(cursor.year, cursor.month)}</h2>
            <button type="button" aria-label="Próximo mês" onClick={() => setCursor((c) => shiftMonth(c.year, c.month, 1))}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="plan-grid" role="grid">
            {WEEKDAYS.map((w) => (
              <div key={w} className="plan-dow" role="columnheader">
                {w}
              </div>
            ))}
            {grid.map((key) => {
              const list = byDay.get(key) ?? [];
              const done = list.filter((i) => i.doneAt !== null).length;
              const outside = Number(key.slice(5, 7)) - 1 !== cursor.month;
              return (
                <button
                  key={key}
                  type="button"
                  role="gridcell"
                  className="plan-day"
                  data-today={key === todayKey}
                  data-selected={key === selected}
                  data-outside={outside}
                  data-exam={key === track.examDate}
                  aria-label={`${dayLabel(key)}${list.length ? `, ${done} de ${list.length} tarefas feitas` : ''}`}
                  aria-pressed={key === selected}
                  onClick={() => setSelected(key)}
                >
                  <span className="plan-num">{Number(key.slice(8))}</span>
                  {key === track.examDate && <span className="plan-flag">Prova</span>}
                  {list.length > 0 && (
                    <span className="plan-count" data-all={done === list.length}>
                      {done}/{list.length}
                      {list.some((i) => i.kind === 'mock') && <span className="plan-mock" title="Simulado" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="muted plan-legend">
            {items.length > 0 ? `${monthDone} de ${items.length} tarefas feitas neste mês.` : 'Nenhuma tarefa neste mês.'}
          </p>
        </section>

        <aside className="plan-side panel stack" aria-label={dayLabel(selected)}>
          <div className="plan-side-head">
            <h2>{selected === todayKey ? 'Hoje' : dayLabel(selected)}</h2>
            {selected !== todayKey && (
              <button
                type="button"
                className="sm"
                onClick={() => {
                  setSelected(todayKey);
                  setCursor({ year: new Date().getFullYear(), month: new Date().getMonth() });
                }}
              >
                Ir para hoje
              </button>
            )}
          </div>
          {dayItems.length === 0 ? (
            <p className="muted">Nada planejado para este dia.</p>
          ) : (
            <>
              <div className="plan-prog" role="progressbar" aria-label="Tarefas do dia" aria-valuenow={dayPct} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${dayPct}%` }} />
              </div>
              <p className="muted">
                {dayDone} de {dayItems.length} feitas · {formatMinutes(totalMin)} planejados
              </p>
              <PlanTaskList items={dayItems} onChange={planQ.reload} />
            </>
          )}
        </aside>
      </div>

      {track.examDate && canGenerate && (
        <details className="panel plan-manage" open={manageOpen}>
          <summary
            onClick={(e) => {
              // Controlado pelo estado: o aberto/fechado inicial depende de já haver cronograma (que chega depois).
              e.preventDefault();
              setOpenManage(!manageOpen);
            }}
          >{items.length > 0 ? 'Ajustar ou refazer o cronograma' : 'Gerar o cronograma'}</summary>
          <div className="plan-manage-body">
            <GenerateForm
              key={track.id}
              track={track}
              defaultMinutes={settingsQ.data?.dailyStudyGoalMin || 60}
              hasPlan={items.length > 0}
              onDone={planQ.reload}
            />
            <AiPlanGenerator
              key={`ai-${track.id}`}
              track={track}
              defaultMinutes={settingsQ.data?.dailyStudyGoalMin || 60}
              onDone={planQ.reload}
            />
          </div>
        </details>
      )}
    </div>
  );
}
