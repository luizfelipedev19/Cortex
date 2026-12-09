import { useState } from 'react';
import type { FormEvent } from 'react';
import { KeyRound, Mail } from 'lucide-react';
import { Link } from 'react-router';
import { forgotPassword } from '../api/auth';
import { AuthLayout } from '../components/AuthLayout';
import { authErrorText } from '../lib/authForm';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(authErrorText(err, 'Não foi possível enviar agora. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={(e) => void onSubmit(e)} aria-labelledby="forgot-title">
        <KeyRound className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
        <h1 id="forgot-title">Esqueci minha senha</h1>
        {sent ? (
          <>
            <p className="success" role="status">
              Se existe uma conta com esse e-mail, enviamos um link para escolher uma nova senha. Ele vale por 1 hora.
            </p>
            <p className="auth-alt">
              <Link to="/login">Voltar para entrar</Link>
            </p>
          </>
        ) : (
          <>
            <p className="auth-sub">Informe o e-mail da sua conta e enviaremos um link.</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="field">
              <label htmlFor="email" className="sr-only">
                E-mail
              </label>
              <Mail className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
              <input
                id="email"
                type="email"
                placeholder="E-mail"
                autoComplete="username"
                required
                autoFocus
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" className="primary auth-submit" disabled={submitting}>
              {submitting ? 'Enviando…' : 'Enviar link'}
            </button>
            <p className="auth-alt">
              Lembrou? <Link to="/login">Entrar</Link>
            </p>
          </>
        )}
      </form>
    </AuthLayout>
  );
}
