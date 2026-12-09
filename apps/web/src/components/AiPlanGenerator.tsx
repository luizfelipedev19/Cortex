import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Bot } from 'lucide-react';
import type { AiPlanItem, Track } from '@cortex/shared';
import { applyAiPlan, generateAiPlan, getAiSettings } from '../api/ai';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { dayLabel, formatMinutes } from '../lib/calendar';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const KIND_LABEL: Record<AiPlanItem['kind'], string> = { study: 'Estudo', review: 'Revisão', mock: 'Simulado' };

/** Cronograma montado pela IA da pessoa: mostra a prévia e só grava depois de aprovado. */
export function AiPlanGenerator({ track, defaultMinutes, onDone }: { track: Track; defaultMinutes: number; onDone: () => void }) {
  const ai = useLoad((s) => getAiSettings(s), []);
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<AiPlanItem[] | null>(null);
  const [busy, setBusy] = useState<'gen' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const byDay = useMemo(() => {
    const m = new Map<string, AiPlanItem[]>();
    for (const i of items ?? []) m.set(i.date, [...(m.get(i.date) ?? []), i]);
    return [...m.entries()];
  }, [items]);

  if (ai.loading && !ai.data) return null;

  if (!ai.data?.configured) {
    return (
      <section className="panel stack" aria-labelledby="ai-plan-title">
        <h2 id="ai-plan-title">
          <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Cronograma com IA
        </h2>
        <p className="muted">Deixe a IA montar seu cronograma com a sua própria chave (a da NVIDIA é gratuita).</p>
        <div className="actions">
          <Link to="/settings#ia" className="button primary">
            Cadastrar minha chave
          </Link>
        </div>
      </section>
    );
  }

  async function generate() {
    setBusy('gen');
    setError(null);
    setDone(null);
    setItems(null);
    try {
      const r = await generateAiPlan(track.id, { dailyMinutes: minutes, weekdays: days, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      setItems(r.items);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!items) return;
    setBusy('apply');
    setError(null);
    try {
      const r = await applyAiPlan(track.id, items);
      setItems(null);
      setDone(`Cronograma aplicado: ${r.saved} tarefas.`);
      onDone();
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel stack" aria-labelledby="ai-plan-title">
      <h2 id="ai-plan-title">
        <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Cronograma com IA
      </h2>
      {!track.examDate ? (
        <p className="muted">Defina a data da prova desta trilha para a IA montar o cronograma até lá.</p>
      ) : (
        <>
          <p className="muted">
            A IA monta as próximas semanas (até 6) com base nos seus temas e pontos fracos. Você vê a prévia antes de
            aplicar; o que já foi feito é mantido.
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void generate();
            }}
          >
            <label htmlFor="aip-min">Minutos de estudo por dia</label>
            <input id="aip-min" type="number" min={15} max={720} step={15} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            <fieldset>
              <legend>Dias de estudo</legend>
              <div className="plan-weekdays">
                {WEEKDAYS.map((w, i) => (
                  <label key={w} className="check">
                    <input
                      type="checkbox"
                      checked={days.includes(i)}
                      onChange={(e) => setDays((p) => (e.target.checked ? [...p, i] : p.filter((d) => d !== i)))}
                    />
                    {w}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor="aip-notes">Pedidos para a IA (opcional)</label>
            <textarea
              id="aip-notes"
              rows={2}
              maxLength={500}
              placeholder="Ex.: mais revisão perto da prova; domingo mais leve"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="actions">
              <button type="submit" className="primary" disabled={busy !== null || days.length === 0 || minutes < 15 || minutes > 720}>
                {busy === 'gen' ? 'Gerando… (pode levar até um minuto)' : 'Gerar com IA'}
              </button>
            </div>
          </form>
        </>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="success" role="status">
          {done}
        </p>
      )}

      {items && (
        <div className="stack">
          <h3>Prévia: {items.length} tarefas</h3>
          <ul className="ai-plan-preview">
            {byDay.map(([date, list]) => (
              <li key={date}>
                <strong>{dayLabel(date)}</strong>
                <ul>
                  {list.map((i, k) => (
                    <li key={k}>
                      <span className="chip">{KIND_LABEL[i.kind]}</span> {i.title} <span className="muted">· {formatMinutes(i.minutes)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="primary" disabled={busy !== null} onClick={() => void apply()}>
              {busy === 'apply' ? 'Aplicando…' : 'Aplicar cronograma'}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => setItems(null)}>
              Descartar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
