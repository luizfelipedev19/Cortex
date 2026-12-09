import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Bell, Star, Trophy, X } from 'lucide-react';
import { levelFor } from '@cortex/shared';
import { getDashboardToday } from '../api/dashboard';
import { checkAchievements } from '../api/engagement';
import { listPlan } from '../api/plan';
import { getSettings } from '../api/settings';
import { dayKey } from '../lib/calendar';
import { fireConfetti } from '../lib/confetti';
import { reminderMessage, shouldRemind } from '../lib/reminder';

const DISMISS_KEY = 'cortex.reminder.dismissed';
const LEVEL_KEY = 'cortex.level';
const NOTIFIED_KEY = 'cortex.reminder.notified';
const CHECK_EVERY_MS = 5 * 60_000;
const MIN_ACHIEVEMENT_GAP_MS = 30_000;

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sem armazenamento: o aviso só não persiste */
  }
};

interface Unlocked {
  code: string;
  title: string;
}

/**
 * Camada de incentivos que vive no layout: avisa quando uma conquista é desbloqueada e,
 * no horário combinado, lembra de estudar (banner no app e, com permissão, notificação do navegador).
 */
export function EngagementLayer() {
  const location = useLocation();
  const [unlocked, setUnlocked] = useState<Unlocked[]>([]);
  const [reminder, setReminder] = useState<string | null>(null);
  const [levelUp, setLevelUp] = useState<string | null>(null);
  const lastCheck = useRef(0);

  // Conquistas: confere ao navegar (no máximo a cada 30 s), que é quando o usuário acabou de fazer algo.
  useEffect(() => {
    const now = Date.now();
    if (now - lastCheck.current < MIN_ACHIEVEMENT_GAP_MS) return;
    lastCheck.current = now;
    checkAchievements()
      .then((r) => {
        if (r.newlyUnlocked.length) {
          setUnlocked((u) => [...u, ...r.newlyUnlocked]);
          fireConfetti();
        }
      })
      .then(() => getDashboardToday())
      .then((d) => {
        const lv = levelFor(d.xp);
        const prev = Number(read(LEVEL_KEY));
        write(LEVEL_KEY, String(lv.level));
        // Sem nível guardado é a primeira visita neste navegador: só registra, sem comemorar.
        if (prev > 0 && lv.level > prev) {
          setLevelUp(`Nível ${lv.level} · ${lv.title}`);
          fireConfetti(160);
        }
      })
      .catch(() => {
        /* incentivo é um extra: falha de rede não deve atrapalhar o estudo */
      });
  }, [location.pathname]);

  useEffect(() => {
    if (!levelUp) return;
    const id = window.setTimeout(() => setLevelUp(null), 7000);
    return () => window.clearTimeout(id);
  }, [levelUp]);

  useEffect(() => {
    if (unlocked.length === 0) return;
    const id = window.setTimeout(() => setUnlocked((u) => u.slice(1)), 7000);
    return () => window.clearTimeout(id);
  }, [unlocked]);

  const evaluate = useCallback(async () => {
    try {
      const settings = await getSettings();
      if (!settings.reminderEnabled) {
        setReminder(null);
        return;
      }
      const now = new Date();
      const today = dayKey(now);
      const [dash, plan] = await Promise.all([getDashboardToday(), listPlan({ from: today, to: today })]);
      const input = {
        studiedMs: dash.studiedMs,
        pendingCards: dash.pending.total,
        pendingPlanTasks: plan.filter((p) => p.doneAt === null && p.kind !== 'mock').length,
      };
      const due = shouldRemind({
        ...input,
        enabled: true,
        time: settings.reminderTime,
        now,
        dismissedDay: read(DISMISS_KEY),
        today,
      });
      if (!due) {
        setReminder(null);
        return;
      }
      const text = reminderMessage(input);
      setReminder(text);
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        read(NOTIFIED_KEY) !== today
      ) {
        write(NOTIFIED_KEY, today);
        new Notification('Hora de estudar', { body: text });
      }
    } catch {
      /* sem rede ou sessão expirada: tenta de novo no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    void evaluate();
    const id = window.setInterval(() => void evaluate(), CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === 'visible' && void evaluate();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [evaluate]);

  const current = unlocked[0];
  return (
    <>
      {reminder && (
        <div className="reminder-banner" role="status">
          <Bell size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>{reminder}</span>
          <Link to="/session" className="button primary">
            Estudar agora
          </Link>
          <button
            type="button"
            aria-label="Dispensar lembrete de hoje"
            onClick={() => {
              write(DISMISS_KEY, dayKey(new Date()));
              setReminder(null);
            }}
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
      {levelUp && !current && (
        <div className="welcome achievement-toast" role="status">
          <Star className="welcome-icon" size={28} strokeWidth={1.75} aria-hidden="true" />
          <div className="welcome-body">
            <strong>Você subiu de nível!</strong>
            <span>{levelUp}</span>
            <Link to="/profile">Ver meu perfil</Link>
          </div>
          <button type="button" className="welcome-close" aria-label="Fechar" onClick={() => setLevelUp(null)}>
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
      {current && (
        <div className="welcome achievement-toast" role="status">
          <Trophy className="welcome-icon" size={28} strokeWidth={1.75} aria-hidden="true" />
          <div className="welcome-body">
            <strong>Conquista desbloqueada!</strong>
            <span>{current.title}</span>
            <Link to="/achievements">Ver conquistas</Link>
          </div>
          <button type="button" className="welcome-close" aria-label="Fechar" onClick={() => setUnlocked((u) => u.slice(1))}>
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
