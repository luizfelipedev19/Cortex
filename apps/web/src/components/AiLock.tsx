import { Link } from 'react-router';
import { Lock } from 'lucide-react';

/** Recurso de IA bloqueado: explica o motivo e leva a pessoa direto para onde cadastrar a credencial. */
export function AiLock({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="panel stack ai-lock" aria-label={`${title} (bloqueado)`}>
      <h2>
        <Lock size={20} strokeWidth={1.75} aria-hidden="true" /> {title}
      </h2>
      <p>
        Este recurso usa IA e está bloqueado porque ainda não há uma credencial de IA na sua conta. Para liberar, configure uma em{' '}
        <strong>Configurações → Inteligência artificial</strong> (a da NVIDIA ou a do Gemini tem plano gratuito).
      </p>
      <p className="muted">O resto do Cortexo funciona normalmente sem IA.</p>
      {children}
      <div className="actions">
        <Link to="/settings?aba=ia" className="button primary">
          Configurar credencial de IA
        </Link>
      </div>
    </section>
  );
}
