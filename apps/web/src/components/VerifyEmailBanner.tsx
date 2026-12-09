import { useState } from 'react';
import { MailWarning } from 'lucide-react';
import { resendVerification } from '../api/auth';
import { useAuth } from '../auth/AuthContext';

/** Aviso para quem ainda não confirmou o e-mail: sem confirmar, não dá para recuperar a conta se a senha for esquecida. */
export function VerifyEmailBanner() {
  const { user } = useAuth();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  if (!user || user.emailVerified) return null;

  async function resend() {
    setState('sending');
    try {
      await resendVerification();
      setState('sent');
    } catch {
      setState('error');
    }
  }

  return (
    <div className="reminder-banner" role="status">
      <MailWarning size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>
        {state === 'sent'
          ? `Enviamos um novo link para ${user.email}. Confira a caixa de entrada e o spam.`
          : state === 'error'
            ? 'Não foi possível reenviar agora. Tente de novo em instantes.'
            : `Confirme seu e-mail (${user.email}) para poder recuperar a conta se esquecer a senha.`}
      </span>
      {state !== 'sent' && (
        <button type="button" className="primary" disabled={state === 'sending'} onClick={() => void resend()}>
          {state === 'sending' ? 'Enviando…' : 'Reenviar link'}
        </button>
      )}
    </div>
  );
}
