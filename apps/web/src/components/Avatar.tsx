import { imageUrl } from '../api/profile';

interface Props {
  displayName: string;
  avatarVersion: number;
  size?: number;
  className?: string;
}

const COLORS = ['#5b4bdb', '#3b9dff', '#d6457c', '#b7791f', '#1f9d73', '#7c5cfc', '#d6455d'];

/** Cor estável por nome: a mesma pessoa tem sempre o mesmo fundo quando não há foto. */
export function colorFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return COLORS[h % COLORS.length]!;
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]![0]!;
  const last = parts.length > 1 ? parts[parts.length - 1]![0]! : '';
  return (first + last).toUpperCase();
}

/** Foto de perfil, ou as iniciais num círculo colorido quando não há foto. */
export function Avatar({ displayName, avatarVersion, size = 40, className = '' }: Props) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (avatarVersion > 0) {
    return (
      <img
        className={`avatar ${className}`}
        src={imageUrl('avatar', avatarVersion)}
        alt=""
        width={size}
        height={size}
        style={style}
      />
    );
  }
  return (
    <span className={`avatar avatar-initials ${className}`} style={{ ...style, background: colorFor(displayName) }} aria-hidden="true">
      {initialsOf(displayName)}
    </span>
  );
}
