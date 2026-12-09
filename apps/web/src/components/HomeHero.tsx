import { Link } from 'react-router';
import { Flame, Target } from 'lucide-react';
import { imageUrl } from '../api/profile';
import { useAuth } from '../auth/AuthContext';
import { greetingFor, motivationFor } from '../pages/greeting';
import { Avatar } from './Avatar';

interface Props {
  /** Dias seguidos de estudo; indefinido enquanto o painel carrega. */
  streak?: number;
  /** Meta do dia em %, ou null quando não há meta definida. */
  goalPct?: number | null;
}

/** Cabeçalho da Início: o banner e a foto do perfil, a saudação e o que importa hoje. */
export function HomeHero({ streak, goalPct }: Props) {
  const { user } = useAuth();
  if (!user) return null;
  const now = new Date();
  // O véu escuro garante o contraste do texto sobre qualquer banner (claro ou escuro).
  const style =
    user.bannerVersion > 0
      ? {
          backgroundImage: `linear-gradient(90deg, rgba(5, 18, 25, 0.78), rgba(5, 18, 25, 0.25)), url('${imageUrl('banner', user.bannerVersion)}')`,
        }
      : undefined;

  return (
    <header className="home-hero" style={style}>
      <Avatar displayName={user.displayName} avatarVersion={user.avatarVersion} size={96} className="home-hero-avatar" />
      <div className="home-hero-text">
        <h1>
          {greetingFor(now)}, {user.displayName}!
        </h1>
        <p>{user.headline ?? motivationFor(now)}</p>
        <div className="home-hero-chips">
          {streak !== undefined && (
            <span className="chip-hero">
              <Flame size={16} strokeWidth={2} aria-hidden="true" />
              {streak} {streak === 1 ? 'dia' : 'dias'} seguidos
            </span>
          )}
          {goalPct !== undefined && goalPct !== null && (
            <span className="chip-hero">
              <Target size={16} strokeWidth={2} aria-hidden="true" />
              Meta de hoje: {goalPct}%
            </span>
          )}
          <Link to="/profile" className="chip-hero chip-hero-link">
            Ver meu perfil
          </Link>
        </div>
      </div>
    </header>
  );
}
