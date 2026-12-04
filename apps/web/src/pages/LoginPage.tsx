import { useState } from 'react';
import type { FormEvent } from 'react';
import { BookOpen, Eye, EyeOff, Layers, Timer } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Usuário ou senha inválidos.';
    if (err.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
    if (err.status === 400) return 'Preencha usuário e senha corretamente.';
  }
  return 'Não foi possível entrar. Tente novamente.';
}

/** Anéis de progresso: o mesmo motivo do anel do dia, em escala grande e só como fundo. */
function RingsArt() {
  return (
    <svg
      className="auth-art"
      viewBox="0 0 640 640"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g className="auth-art-tracks" strokeWidth="1.5">
        <circle cx="320" cy="320" r="120" />
        <circle cx="320" cy="320" r="200" />
        <circle cx="320" cy="320" r="280" />
        <circle cx="320" cy="320" r="360" />
      </g>
      <g transform="rotate(-90 320 320)" strokeLinecap="round">
        <circle className="auth-art-arc auth-art-arc-a" cx="320" cy="320" r="200" strokeWidth="12" />
        <circle className="auth-art-arc auth-art-arc-b" cx="320" cy="320" r="280" strokeWidth="5" />
        <circle className="auth-art-arc auth-art-arc-c" cx="320" cy="320" r="120" strokeWidth="5" />
      </g>
      <circle className="auth-art-dot" cx="320" cy="120" r="7" />
      <circle className="auth-art-dot auth-art-dot-soft" cx="598" cy="320" r="5" />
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
        <RingsArt />
        <div className="auth-brand">
          Cortex
          <small>Seus estudos, em foco.</small>
        </div>
        <div className="auth-pitch">
          <p className="auth-headline">Estude com foco. Revise na hora certa.</p>
          <ul className="auth-points">
            <li>
              <BookOpen size={20} strokeWidth={1.75} aria-hidden="true" />
              Anotações, flashcards e questões em um só lugar
            </li>
            <li>
              <Layers size={20} strokeWidth={1.75} aria-hidden="true" />
              Revisão espaçada que mostra o que revisar hoje
            </li>
            <li>
              <Timer size={20} strokeWidth={1.75} aria-hidden="true" />
              Simulados com nota estimada e pontos fracos
            </li>
          </ul>
        </div>
      </aside>

      <section className="auth-panel">
        <form className="auth-form" onSubmit={(e) => void onSubmit(e)} aria-labelledby="login-title">
          <h1 id="login-title">Entrar</h1>
          <p className="auth-sub">Continue de onde parou.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <label htmlFor="username">Usuário</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            required
            autoFocus
            maxLength={64}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <label htmlFor="password">Senha</label>
          <div className="pw">
            <input
              id="password"
              name="password"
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
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </section>
    </main>
  );
}
