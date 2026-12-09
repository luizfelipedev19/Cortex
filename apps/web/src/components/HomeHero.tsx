import { Link } from 'react-router';
import { Flame, Star, Target } from 'lucide-react';
import { levelFor } from '@cortex/shared';
import { imageUrl } from '../api/profile';
import { useAuth } from '../auth/AuthContext';
import { greetingFor, motivationFor } from '../pages/greeting';
import { Avatar } from './Avatar';

interface Props {
  /** Dias seguidos de estudo; indefinido enquanto o painel carrega. */
  streak?: number;
  /** Meta do dia em %, ou null quando não há meta definida. */
  goalPct?: number | null;
  /** XP total; indefinido enquanto o painel carrega. */
  xp?: number;
}

/** Cabeçalho da Início: o banner e a foto do perfil, a saudação e o que importa hoje. */
export function HomeHero({ streak, goalPct, xp }: Props) {
  const { user } = useAuth();
  if (!user) return null;
  const now = new Date();
  const lvl = xp === undefined ? null : levelFor(xp);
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
          {lvl && (
            <span className="chip-hero" title={`${lvl.xpInLevel}/${lvl.xpForNext} XP para o nível ${lvl.level + 1}`}>
              <Star size={16} strokeWidth={2} aria-hidden="true" />
              Nível {lvl.level} · {lvl.title}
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
        {lvl && (
          <div className="xp-bar hero-xp" role="progressbar" aria-label="Progresso para o próximo nível" aria-valuenow={lvl.pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${lvl.pct}%` }} />
          </div>
        )}
      </div>
    </header>
  );
}
