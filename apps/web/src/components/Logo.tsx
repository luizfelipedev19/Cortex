import { useId } from 'react';

/** Marca do Cortexo: uma mente-nuvem sorridente com uma faísca de ideia. */
export function LogoMark({ className = 'auth-logo', size }: { className?: string; size?: number }) {
  // id único: a marca aparece mais de uma vez na página e um <defs> escondido (display:none) não serve a outras cópias.
  const gid = `lm-${useId().replace(/:/g, '')}`;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B3A8FF" />
          <stop offset="1" stopColor="#6F5CF0" />
        </linearGradient>
      </defs>
      <g fill={`url(#${gid})`}>
        <circle cx="23" cy="34" r="12" />
        <circle cx="41" cy="34" r="12" />
        <circle cx="32" cy="27" r="11" />
        <rect x="14" y="34" width="36" height="18" rx="9" />
      </g>
      <path d="M32 19c-2 5 2 8 0 13" stroke="#17132F" strokeWidth="2.4" strokeLinecap="round" opacity="0.5" />
      <circle cx="26" cy="40" r="2.6" fill="#17132F" />
      <circle cx="38" cy="40" r="2.6" fill="#17132F" />
      <path d="M27 45q5 5 10 0" stroke="#17132F" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M52 6l2.2 5.3 5.3 2.2-5.3 2.2L52 21l-2.2-5.3-5.3-2.2 5.3-2.2z" fill="#FFB703" />
    </svg>
  );
}
