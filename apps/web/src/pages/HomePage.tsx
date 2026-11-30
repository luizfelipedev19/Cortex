import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme';

export function HomePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();

  async function onLogout() {
    await logout().catch(() => undefined);
    void navigate('/login', { replace: true });
  }

  return (
    <main className="card-page">
      <section className="card">
        <h1>Olá, {user?.username}</h1>
        <div className="actions">
          <button type="button" onClick={toggle}>
            Tema: {theme === 'dark' ? 'escuro' : 'claro'}
          </button>
          <button type="button" className="primary" onClick={() => void onLogout()}>
            Sair
          </button>
        </div>
      </section>
    </main>
  );
}
