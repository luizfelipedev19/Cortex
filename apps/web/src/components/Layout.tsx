import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme';

const LINKS = [
  { to: '/', label: 'Início', end: true },
  { to: '/notes', label: 'Notas' },
  { to: '/cards', label: 'Cards' },
  { to: '/review', label: 'Revisar' },
  { to: '/search', label: 'Buscar' },
  { to: '/tracks', label: 'Trilhas' },
  { to: '/settings', label: 'Configurações' },
];

export function Layout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();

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
        <Outlet />
      </main>
    </div>
  );
}
