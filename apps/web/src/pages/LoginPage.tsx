import { useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, GraduationCap, Lock, LogIn, Mail } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { AuthLayout } from '../components/AuthLayout';
import { markWelcome } from '../components/WelcomePopup';
import { authErrorText } from '../lib/authForm';

interface LoginState {
  registered?: boolean;
  reset?: boolean;
  email?: string;
}

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const state = (useLocation().state ?? {}) as LoginState;
  const [email, setEmail] = useState(state.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      markWelcome();
      await login({ email: email.trim(), password });
      void navigate('/', { replace: true });
    } catch (err) {
      setError(authErrorText(err, 'Não foi possível entrar. Tente novamente.'));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={(e) => void onSubmit(e)} aria-labelledby="login-title">
        <GraduationCap className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
        <h1 id="login-title">Entrar</h1>
        <p className="auth-sub">Continue de onde parou.</p>
        {state.registered && !error && (
          <p className="success" role="status">
            Conta criada! Agora entre com o seu e-mail e a sua senha.
          </p>
        )}
        {state.reset && !error && (
          <p className="success" role="status">
            Senha alterada! Entre com a nova senha.
          </p>
        )}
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
            name="email"
            type="email"
            placeholder="E-mail"
            autoComplete="username"
            required
            autoFocus={!state.email}
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password" className="sr-only">
            Senha
          </label>
          <Lock className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="password"
            name="password"
            placeholder="Senha"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            autoFocus={Boolean(state.email)}
            maxLength={256}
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
        <button type="submit" className="primary auth-submit" disabled={submitting}>
          <LogIn size={18} strokeWidth={1.75} aria-hidden="true" />
          {submitting ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="auth-alt">
          <Link to="/forgot-password">Esqueci minha senha</Link>
        </p>
        <p className="auth-alt">
          Ainda não tem conta? <Link to="/register">Criar conta</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
