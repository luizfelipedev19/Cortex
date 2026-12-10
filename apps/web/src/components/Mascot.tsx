export type MascotMood = 'happy' | 'cheer' | 'sleepy';

const INK = '#17132F';

/**
 * Mascote do Cortexo: o Gato Gênio, de óculos e com um livro de estudos.
 * Decorativo (aria-hidden): quem precisa do significado lê o texto ao lado.
 */
export function Mascot({ mood = 'happy', size = 120 }: { mood?: MascotMood; size?: number }) {
  const sleepy = mood === 'sleepy';
  return (
    <svg
      className="mascot"
      data-mood={mood}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="60" cy="112" rx="32" ry="5" fill="currentColor" opacity="0.14" />

      {/* rabo */}
      <path d="M92 98 C112 98 116 70 104 62" stroke="#8B7BFF" strokeWidth="9" strokeLinecap="round" />

      {/* corpo */}
      <rect x="28" y="60" width="64" height="48" rx="24" fill="#8B7BFF" />
      <ellipse cx="60" cy="88" rx="17" ry="15" fill="#CFC7FF" opacity="0.55" />

      {/* livro */}
      <g transform="rotate(-6 60 98)">
        <rect x="36" y="84" width="48" height="24" rx="4" fill="#FFB703" />
        <rect x="36" y="84" width="8" height="24" rx="3" fill="#C98A00" />
        <path d="M52 92 h24 M52 99 h18" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity="0.75" />
      </g>
      <ellipse cx="38" cy="100" rx="7" ry="5" fill="#9A8CFF" />
      <ellipse cx="82" cy="100" rx="7" ry="5" fill="#9A8CFF" />

      {/* cabeça com orelhas */}
      <path d="M24 56 L26 20 L48 36 Q60 32 72 36 L94 20 L96 56 C96 84 24 84 24 56Z" fill="#9A8CFF" />
      <path d="M32 29 l1 14 9 -7z M88 29 l-1 14 -9 -7z" fill="#FF8AA0" opacity="0.75" />
      <path d="M44 25 q4 -6 10 -7 M30 54 q-1 -8 2 -14" stroke="#B8ADFF" strokeWidth="3" strokeLinecap="round" opacity="0.7" />

      {/* olhos */}
      {sleepy ? (
        <g stroke={INK} strokeWidth="3.4" strokeLinecap="round">
          <path d="M38 56 Q46 62 54 56" />
          <path d="M66 56 Q74 62 82 56" />
        </g>
      ) : (
        <g>
          <circle cx="46" cy="56" r="8.5" fill="#fff" />
          <circle cx="74" cy="56" r="8.5" fill="#fff" />
          <circle cx="47.5" cy="57" r="4.8" fill={INK} />
          <circle cx="75.5" cy="57" r="4.8" fill={INK} />
          <circle cx="49.5" cy="54.8" r="1.7" fill="#fff" />
          <circle cx="77.5" cy="54.8" r="1.7" fill="#fff" />
        </g>
      )}

      {/* óculos redondos de gênio */}
      <g stroke={INK} strokeWidth="3" fill="#fff" fillOpacity="0.14">
        <circle cx="46" cy="56" r="12.5" />
        <circle cx="74" cy="56" r="12.5" />
        <path d="M58 55 q2 -3 4 0" fill="none" />
      </g>
      <path d="M38 49 q5 -5 11 -3" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />

      {/* focinho, bigodes e boca */}
      <ellipse cx="32" cy="72" rx="6" ry="3.4" fill="#FF8AA0" opacity="0.55" />
      <ellipse cx="88" cy="72" rx="6" ry="3.4" fill="#FF8AA0" opacity="0.55" />
      <path d="M56.5 69 l3.5 4 3.5 -4z" fill="#FF8AA0" />
      {mood === 'cheer' ? (
        <path d="M51 75 Q60 90 69 75 Z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      ) : sleepy ? (
        <path d="M56 77 Q60 79 64 77" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      ) : (
        <path d="M60 73 v3 M52 77 q8 6 8 -1 q0 7 8 1" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      )}
      <path d="M28 68 h-13 M28 73 l-12 4 M92 68 h13 M92 73 l12 4" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity="0.8" />

      {mood === 'cheer' && (
        <g fill="#FFB703">
          <path d="M12 26 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
          <path d="M104 16 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" />
        </g>
      )}
      {sleepy && (
        <g fill="#3B9DFF" fontFamily="var(--font-display)" fontWeight="800">
          <text x="92" y="30" fontSize="14">
            z
          </text>
          <text x="102" y="18" fontSize="10">
            z
          </text>
        </g>
      )}
    </svg>
  );
}
