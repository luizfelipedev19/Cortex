import { useEffect, useRef, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { verifyEmail } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { AuthLayout } from '../components/AuthLayout';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { user, setUser } = useAuth();
  const [state, setState] = useState<'loading' | 'ok' | 'invalid'>(token ? 'loading' : 'invalid');
  // O link é de uso único e o StrictMode roda o efeito duas vezes em dev: só o primeiro pedido conta.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verifyEmail(token).then(
      () => {
        setState('ok');
        if (user) setUser({ ...user, emailVerified: true });
      },
      () => setState('invalid'),
    );
  }, [token, user, setUser]);

  return (
    <AuthLayout>
      <div className="auth-card">
        <MailCheck className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
        <h1>Confirmação de e-mail</h1>
        {state === 'loading' && <p className="auth-sub">Confirmando…</p>}
        {state === 'ok' && (
          <p className="success" role="status">
            E-mail confirmado! Obrigado.
          </p>
        )}
        {state === 'invalid' && (
          <p className="error" role="alert">
            Este link não vale mais (já foi usado ou venceu). Entre na sua conta e peça um novo pelo aviso no topo.
          </p>
        )}
        <p className="auth-alt">
          <Link to={user ? '/' : '/login'}>{user ? 'Ir para o início' : 'Entrar'}</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
