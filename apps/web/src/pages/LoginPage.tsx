import { useState } from 'react';
import type { FormEvent } from 'react';
import { BarChart3, BookOpen, Eye, EyeOff, GraduationCap, Lock, LogIn, User, Zap } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { LoginScene } from '../components/LoginScene';
import { markWelcome } from '../components/WelcomePopup';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Usuário ou senha inválidos.';
    if (err.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
    if (err.status === 400) return 'Preencha usuário e senha corretamente.';
  }
  return 'Não foi possível entrar. Tente novamente.';
}

/** Marca: dois losangos concêntricos com um ponto no centro. */
function LogoMark() {
  return (
    <svg className="auth-logo" viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <path d="M24 3 45 24 24 45 3 24Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 13 35 24 24 35 13 24Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="3" fill="currentColor" />
    </svg>
  );
}

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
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
      await login({ username: username.trim(), password });
      void navigate('/', { replace: true });
    } catch (err) {
      setError(messageFor(err));
      setSubmitting(false);
    }
  }

  return (
    <main className="auth">
      <aside className="auth-hero">
        <LoginScene />
        <div className="auth-brand">
          <LogoMark />
          <span>
            Cortex
            <small>Seus estudos, em foco.</small>
          </span>
        </div>
        <div className="auth-pitch">
          <p className="auth-headline">
            Estude com foco.
            <span className="auth-accent">Revise na hora certa.</span>
          </p>
          <p className="auth-lead">
            Anotações, flashcards e questões em um só lugar para potencializar seu aprendizado.
          </p>
          <ul className="auth-points">
            <li>
              <BookOpen size={22} strokeWidth={1.75} aria-hidden="true" />
              Organize seus estudos
            </li>
            <li>
              <Zap size={22} strokeWidth={1.75} aria-hidden="true" />
              Revise o que importa
            </li>
            <li>
              <BarChart3 size={22} strokeWidth={1.75} aria-hidden="true" />
              Acompanhe seu progresso
            </li>
          </ul>
        </div>
      </aside>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={(e) => void onSubmit(e)} aria-labelledby="login-title">
          <GraduationCap className="auth-cap" size={44} strokeWidth={1.75} aria-hidden="true" />
          <h1 id="login-title">Entrar</h1>
          <p className="auth-sub">Continue de onde parou.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="field">
            <label htmlFor="username" className="sr-only">
              Usuário
            </label>
            <User className="field-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
            <input
              id="username"
              name="username"
              placeholder="Usuário"
              autoComplete="username"
              required
              autoFocus
              maxLength={64}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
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
        </form>
      </section>
    </main>
  );
}
