import { useAuth } from '../auth/AuthContext';

// U6 transforma esta página no dashboard.
export function HomePage() {
  const { user } = useAuth();
  return (
    <div className="page">
      <h1>Olá, {user?.username}</h1>
    </div>
  );
}
