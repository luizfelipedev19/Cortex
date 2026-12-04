import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { isFieldTarget } from '../pages/reviewKeys';
import { useTheme } from '../theme';

const LINKS = [
  { to: '/', label: 'Início', end: true },
  { to: '/notes', label: 'Notas' },
  { to: '/cards', label: 'Cards' },
  { to: '/questions', label: 'Questões' },
  { to: '/review', label: 'Revisar' },
  { to: '/exams', label: 'Simulados' },
  { to: '/progress', label: 'Progresso' },
  { to: '/study', label: 'Estudo' },
  { to: '/search', label: 'Buscar' },
  { to: '/tracks', label: 'Trilhas' },
  { to: '/settings', label: 'Configurações' },
];

export function Layout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();

  // Atalho global "/" foca a busca, exceto quando se está digitando.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || isFieldTarget(e.target)) return;
      e.preventDefault();
      const input = document.getElementById('search-q');
      if (input) input.focus();
      else void navigate('/search');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  async function onLogout() {
    await logout().catch(() => undefined);
    void navigate('/login', { replace: true });
  }

  return (
    <div className="layout">
      <header className="topbar">
        <nav aria-label="Principal">
          <ul>
            {LINKS.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} end={l.end}>
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="topbar-actions">
          <button type="button" onClick={toggle} aria-label="Alternar tema">
            {theme === 'dark' ? 'Escuro' : 'Claro'}
          </button>
          <button type="button" onClick={() => void onLogout()}>
            Sair
          </button>
        </div>
      </header>
      <main className="content">
        <Suspense
          fallback={
            <p className="status" role="status">
              Carregando…
            </p>
          }
        >
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
