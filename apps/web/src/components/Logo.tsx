import { useId } from 'react';

/** Marca do Cortexo: o rosto do Gato Gênio, de óculos, com uma faísca de ideia. */
export function LogoMark({ className = 'auth-logo', size }: { className?: string; size?: number }) {
  // id único: a marca aparece mais de uma vez na página e um <defs> escondido (display:none) não serve a outras cópias.
  const gid = `lm-${useId().replace(/:/g, '')}`;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B3A8FF" />
          <stop offset="1" stopColor="#6F5CF0" />
        </linearGradient>
      </defs>
      <path d="M8 34 L10 8 L25 19 Q32 17 39 19 L54 8 L56 34 C56 56 8 56 8 34Z" fill={`url(#${gid})`} />
      <path d="M14 15 l1 9 6 -5z M50 15 l-1 9 -6 -5z" fill="#FF8AA0" opacity="0.8" />
      <g fill="#fff"><circle cx="23" cy="35" r="6" /><circle cx="41" cy="35" r="6" /></g>
      <g fill="#17132F"><circle cx="24" cy="36" r="3" /><circle cx="42" cy="36" r="3" /></g>
      <g stroke="#17132F" strokeWidth="2.4" fill="none"><circle cx="23" cy="35" r="8.4" /><circle cx="41" cy="35" r="8.4" /><path d="M31 34q1 -2 2 0" /></g>
      <path d="M30 42.5 l2 2.4 2 -2.4z" fill="#FF8AA0" />
      <path d="M32 45v2M27.5 48q4.5 3.4 4.5 -1q0 4.4 4.5 1" stroke="#17132F" strokeWidth="2" strokeLinecap="round" />
      <path d="M54 4l2 4.8 4.8 2-4.8 2-2 4.8-2-4.8-4.8-2 4.8-2z" fill="#FFB703" />
    </svg>
  );
}
