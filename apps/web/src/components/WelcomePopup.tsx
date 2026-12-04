import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { greetingFor, motivationFor } from '../pages/greeting';

const FLAG = 'cortex.welcome';
const AUTO_CLOSE_MS = 8000;

/** Marcado pela tela de login; sessionStorage sobrevive ao redirecionamento sem depender do router. */
export function markWelcome(): void {
  try {
    sessionStorage.setItem(FLAG, '1');
  } catch {
    /* armazenamento bloqueado: apenas não mostra o aviso */
  }
}

function consumeWelcome(): boolean {
  try {
    const on = sessionStorage.getItem(FLAG) === '1';
    sessionStorage.removeItem(FLAG);
    return on;
  } catch {
    return false;
  }
}

export function WelcomePopup({ name }: { name: string }) {
  const [open, setOpen] = useState(consumeWelcome);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => setOpen(false), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [open]);

  if (!open) return null;
  const now = new Date();
  return (
    <div className="welcome" role="status">
      <Sparkles className="welcome-icon" size={28} strokeWidth={1.75} aria-hidden="true" />
      <div className="welcome-body">
        <strong>
          {greetingFor(now)}, {name}! Bem-vindo de volta.
        </strong>
        <span>{motivationFor(now)}</span>
      </div>
      <button type="button" className="welcome-close" aria-label="Fechar" onClick={() => setOpen(false)}>
        <X size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
