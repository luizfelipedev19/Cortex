import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Settings } from '@cortex/shared';
import { getSettings, updateSettings } from '../api/settings';
import { AccountSection } from '../components/AccountSection';
import { AiSection } from '../components/AiSection';
import { errorText, useLoad } from '../hooks/useLoad';
import { Loading } from '../components/Loading';

function timezones(current: string): string[] {
  const list =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return list.includes(current) ? list : [current, ...list];
}

export function SettingsPage() {
  const { data, error, loading } = useLoad(getSettings, []);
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
  return (
    <>
      <SettingsForm initial={data} />
      <AiSection />
      <AccountSection />
    </>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [newLimit, setNewLimit] = useState(String(initial.dailyNewLimit));
  const [reviewLimit, setReviewLimit] = useState(String(initial.dailyReviewLimit));
  const [goal, setGoal] = useState(String(initial.dailyStudyGoalMin));
  const [tz, setTz] = useState(initial.timezone);
  const [autoCard, setAutoCard] = useState(initial.autoCardOnWrong);
  const [remind, setRemind] = useState(initial.reminderEnabled);
  const [remindAt, setRemindAt] = useState(initial.reminderTime);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const zones = timezones(initial.timezone);
  const hasList = zones.length > 1;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const s = await updateSettings({
        dailyNewLimit: Number(newLimit),
        dailyReviewLimit: Number(reviewLimit),
        timezone: tz,
        dailyStudyGoalMin: Number(goal),
        autoCardOnWrong: autoCard,
        reminderEnabled: remind,
        reminderTime: remindAt,
      });
      setNewLimit(String(s.dailyNewLimit));
      setReviewLimit(String(s.dailyReviewLimit));
      setGoal(String(s.dailyStudyGoalMin));
      setTz(s.timezone);
      setAutoCard(s.autoCardOnWrong);
      setRemind(s.reminderEnabled);
      setRemindAt(s.reminderTime);
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="page stack narrow-form" onSubmit={(e) => void onSubmit(e)}>
      <h1>Configurações</h1>
      <label htmlFor="s-new">Novos cards por dia</label>
      <input
        id="s-new"
        type="number"
        min={0}
        max={9999}
        value={newLimit}
        onChange={(e) => setNewLimit(e.target.value)}
        required
      />
      <label htmlFor="s-review">Revisões por dia</label>
      <input
        id="s-review"
        type="number"
        min={0}
        max={99999}
        value={reviewLimit}
        onChange={(e) => setReviewLimit(e.target.value)}
        required
      />
      <label htmlFor="s-goal">Meta diária de estudo (minutos)</label>
      <input
        id="s-goal"
        type="number"
        min={0}
        max={1440}
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        aria-describedby="s-goal-help"
        required
      />
      <p id="s-goal-help" className="muted">
        De 0 a 1440. Use 0 para desligar a meta.
      </p>
      <label htmlFor="s-tz">Fuso horário</label>
      {hasList ? (
        <select id="s-tz" value={tz} onChange={(e) => setTz(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      ) : (
        <input id="s-tz" value={tz} onChange={(e) => setTz(e.target.value)} required />
      )}
      <p className="muted">
        O fuso define o início do dia de estudo. Trocar afeta só revisões futuras.
      </p>
      <label className="check">
        <input type="checkbox" checked={autoCard} onChange={(e) => setAutoCard(e.target.checked)} />
        Criar um card de revisão automaticamente quando eu errar uma questão
      </label>
      <fieldset className="stack">
        <legend>Lembrete diário</legend>
        <label className="check">
          <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
          Lembrar-me de estudar
        </label>
        <label htmlFor="s-remind-time">Horário do lembrete</label>
        <input
          id="s-remind-time"
          type="time"
          value={remindAt}
          disabled={!remind}
          onChange={(e) => setRemindAt(e.target.value)}
          required
        />
        <p className="muted">
          O aviso aparece dentro do Cortex enquanto ele estiver aberto, e só se ainda houver algo a fazer hoje.
          {perm === 'granted' && ' As notificações do navegador estão permitidas.'}
        </p>
        {perm === 'default' && (
          <button type="button" onClick={() => void Notification.requestPermission().then(setPerm)}>
            Permitir notificações do navegador
          </button>
        )}
        {perm === 'denied' && (
          <p className="muted">As notificações estão bloqueadas no navegador; o aviso só aparece dentro do app.</p>
        )}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="success" role="status">
          Configurações salvas.
        </p>
      )}
      <button type="submit" className="primary" disabled={saving}>
        {saving ? 'Salvando…' : 'Salvar'}
      </button>
    </form>
  );
}
