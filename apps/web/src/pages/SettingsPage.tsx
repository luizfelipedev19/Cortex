import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Bot, Palette, SlidersHorizontal, UserRound } from 'lucide-react';
import type { FormEvent } from 'react';
import type { Settings } from '@cortex/shared';
import { getSettings, updateSettings } from '../api/settings';
import { AccountSection } from '../components/AccountSection';
import { AppearanceSection } from '../components/AppearanceSection';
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
  return <SettingsTabs data={data} />;
}

const TABS = [
  { id: 'estudo', label: 'Estudo e lembretes', icon: SlidersHorizontal },
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'ia', label: 'Inteligência artificial', icon: Bot },
  { id: 'conta', label: 'Conta e segurança', icon: UserRound },
] as const;
type TabId = (typeof TABS)[number]['id'];

function SettingsTabs({ data }: { data: Settings }) {
  // O link /settings#ia (e ?aba=) abre direto na aba certa.
  const [params, setParams] = useSearchParams();
  const hash = typeof window === 'undefined' ? '' : window.location.hash.replace('#', '');
  const wanted = params.get('aba') ?? hash;
  const tab: TabId = TABS.some((x) => x.id === wanted) ? (wanted as TabId) : 'estudo';
  const go = (id: TabId) => setParams(id === 'estudo' ? {} : { aba: id }, { replace: true });

  return (
    <div className="page settings">
      <header className="settings-head">
        <h1>Configurações</h1>
        <p className="muted">Ajuste como o Cortexo organiza seus estudos, a IA e a sua conta.</p>
      </header>
      <div className="settings-tabs" role="tablist" aria-label="Seções">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go(id)}>
            <Icon size={18} strokeWidth={1.75} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="settings-panel">
        {tab === 'estudo' && <SettingsForm initial={data} />}
        {tab === 'aparencia' && <AppearanceSection />}
        {tab === 'ia' && <AiSection />}
        {tab === 'conta' && <AccountSection />}
      </div>
    </div>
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
    <form className="settings-form" onSubmit={(e) => void onSubmit(e)}>
      <section className="panel settings-card">
        <h2>Ritmo de estudo</h2>
        <p className="muted">Quanto você quer estudar por dia e como o dia é contado.</p>
        <div className="settings-grid">
          <div className="field-block">
            <label htmlFor="s-new">Novos cards por dia</label>
            <input id="s-new" type="number" min={0} max={9999} value={newLimit} onChange={(e) => setNewLimit(e.target.value)} required />
          </div>
          <div className="field-block">
            <label htmlFor="s-review">Revisões por dia</label>
            <input id="s-review" type="number" min={0} max={99999} value={reviewLimit} onChange={(e) => setReviewLimit(e.target.value)} required />
          </div>
          <div className="field-block">
            <label htmlFor="s-goal">Meta diária (minutos)</label>
            <input id="s-goal" type="number" min={0} max={1440} value={goal} onChange={(e) => setGoal(e.target.value)} aria-describedby="s-goal-help" required />
            <small id="s-goal-help" className="muted">
              De 0 a 1440. Use 0 para desligar a meta.
            </small>
          </div>
          <div className="field-block">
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
            <small className="muted">Define o início do dia de estudo; afeta só revisões futuras.</small>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={autoCard} onChange={(e) => setAutoCard(e.target.checked)} />
          Criar um card de revisão automaticamente quando eu errar uma questão
        </label>
      </section>

      <section className="panel settings-card">
        <h2>Lembrete diário</h2>
        <p className="muted">
          O aviso aparece dentro do Cortexo enquanto ele estiver aberto, e só se ainda houver algo a fazer hoje.
        </p>
        <div className="settings-grid">
          <label className="check">
            <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
            Lembrar-me de estudar
          </label>
          <div className="field-block">
            <label htmlFor="s-remind-time">Horário</label>
            <input id="s-remind-time" type="time" value={remindAt} disabled={!remind} onChange={(e) => setRemindAt(e.target.value)} required />
          </div>
        </div>
        {perm === 'granted' && <p className="muted">As notificações do navegador estão permitidas.</p>}
        {perm === 'default' && (
          <div>
            <button type="button" onClick={() => void Notification.requestPermission().then(setPerm)}>
              Permitir notificações do navegador
            </button>
          </div>
        )}
        {perm === 'denied' && <p className="muted">As notificações estão bloqueadas no navegador; o aviso só aparece dentro do app.</p>}
      </section>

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
      <div className="settings-save">
        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </div>
    </form>
  );
}
