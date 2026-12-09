import { useState } from 'react';
import type { FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { resetPassword } from '../api/auth';
import { ApiError } from '../api/client';
import { AuthLayout } from '../components/AuthLayout';
import { authErrorText, passwordHelp } from '../lib/authForm';

function resetErrorText(err: unknown): string {
  if (err instanceof ApiError && err.error === 'invalid_token') {
    return 'Este link não vale mais (já foi usado ou venceu). Peça um novo.';
  }
  if (err instanceof ApiError && err.error === 'weak_password') {
    return 'Essa senha não é aceita: escolha outra, maior e sem o seu e-mail.';
  }
  return authErrorText(err, 'Não foi possível redefinir. Tente novamente.');
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const help = passwordHelp(password, '');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await resetPassword(token, password);
      void navigate('/login', { replace: true, state: { reset: true } });
    } catch (err) {
      setError(resetErrorText(err));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={(e) => void onSubmit(e)} aria-labelledby="reset-title">
        <Lock className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
        <h1 id="reset-title">Nova senha</h1>
        {!token ? (
          <p className="error" role="alert">
            Link incompleto. Abra o link do e-mail ou <Link to="/forgot-password">peça um novo</Link>.
          </p>
        ) : (
          <>
            <p className="auth-sub">Escolha uma senha nova. Você sairá dos outros dispositivos.</p>
            {error && (
              <p className="error" role="alert">
                {error} <Link to="/forgot-password">Pedir novo link</Link>
              </p>
            )}
            <div className="field">
              <label htmlFor="password" className="sr-only">
                Nova senha
              </label>
              <Lock className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
              <input
                id="password"
                type="password"
                placeholder="Nova senha"
                autoComplete="new-password"
                required
                autoFocus
                maxLength={256}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {help && <p className="muted">{help}</p>}
            <button
              type="submit"
              className="primary auth-submit"
              disabled={submitting || help !== null || password.length === 0}
            >
              {submitting ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </>
        )}
      </form>
    </AuthLayout>
  );
}
