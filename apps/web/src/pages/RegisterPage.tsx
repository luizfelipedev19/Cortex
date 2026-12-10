import { useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, User, UserPlus } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router';
import { registerAccount } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { AuthLayout } from '../components/AuthLayout';
import { authErrorText, passwordHelp } from '../lib/authForm';

export function RegisterPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const help = passwordHelp(password, email);
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit =
    displayName.trim() !== '' && email.trim() !== '' && password !== '' && !help && !mismatch && confirm !== '' && accepted;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      await registerAccount({ email: email.trim(), displayName: displayName.trim(), password, acceptTerms: true });
      // Depois do cadastro, a pessoa vai para o login (com o e-mail já preenchido).
      void navigate('/login', { replace: true, state: { registered: true, email: email.trim().toLowerCase() } });
    } catch (err) {
      setError(authErrorText(err, 'Não foi possível criar a conta. Tente novamente.'));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={(e) => void onSubmit(e)} aria-labelledby="register-title">
        <UserPlus className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
        <h1 id="register-title">Criar conta</h1>
        <p className="auth-sub">Leva menos de um minuto.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="reg-name" className="sr-only">
            Nome
          </label>
          <User className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="reg-name"
            name="name"
            placeholder="Seu nome"
            autoComplete="name"
            required
            autoFocus
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="reg-email" className="sr-only">
            E-mail
          </label>
          <Mail className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="reg-email"
            name="email"
            type="email"
            placeholder="E-mail"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="reg-password" className="sr-only">
            Senha
          </label>
          <Lock className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="reg-password"
            name="new-password"
            placeholder="Senha (mínimo de 10 caracteres)"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            maxLength={128}
            aria-describedby="reg-password-help"
            aria-invalid={help !== null}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            className="pw-toggle"
            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? (
              <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
        <p id="reg-password-help" className={help ? 'field-help field-help-bad' : 'field-help'}>
          {help ?? 'Dica: uma frase longa é mais segura e mais fácil de lembrar que símbolos.'}
        </p>
        <div className="field">
          <label htmlFor="reg-confirm" className="sr-only">
            Confirmar senha
          </label>
          <Lock className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="reg-confirm"
            name="confirm-password"
            placeholder="Repita a senha"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            maxLength={128}
            aria-invalid={mismatch}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        {mismatch && (
          <p className="field-help field-help-bad" role="status">
            As senhas não são iguais.
          </p>
        )}
        <label className="check auth-terms">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>
            Li e concordo com os <Link to="/termos" target="_blank">Termos de Uso</Link> e a{' '}
            <Link to="/privacidade" target="_blank">Política de Privacidade</Link>.
          </span>
        </label>
        <button type="submit" className="primary auth-submit" disabled={!canSubmit || submitting}>
          <UserPlus size={18} strokeWidth={1.75} aria-hidden="true" />
          {submitting ? 'Criando…' : 'Criar conta'}
        </button>
        <p className="auth-alt">
          Já tem conta? <Link to="/login">Entrar</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
