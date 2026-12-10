export type MascotMood = 'happy' | 'cheer' | 'sleepy' | 'think' | 'oops' | 'wow';

const INK = '#17132F';

/** Onde ficam as pupilas em cada humor (centro do olho esquerdo em 47.5,57). */
const PUPIL: Record<MascotMood, { dx: number; dy: number; r: number }> = {
  happy: { dx: 0, dy: 0, r: 4.8 },
  cheer: { dx: 0, dy: 0, r: 4.8 },
  sleepy: { dx: 0, dy: 0, r: 4.8 },
  think: { dx: 3, dy: -3.5, r: 4.6 },
  oops: { dx: 0, dy: 2.5, r: 3.8 },
  wow: { dx: 0, dy: 0, r: 3 },
};

/**
 * Mascote do Cortexo: o Gato Gênio, de óculos e com um livro de estudos. Expressões: feliz, animado, sonolento,
 * pensando, ops (errou) e uau (nível novo). A fase (1 a 5) acrescenta acessórios conforme o nível: capelo, chapéu de mago, louros e coroa. Decorativo (aria-hidden): quem precisa do significado lê o texto ao lado.
 */
export function Mascot({ mood = 'happy', size = 120, stage = 1 }: { mood?: MascotMood; size?: number; stage?: number }) {
  const sleepy = mood === 'sleepy';
  const p = PUPIL[mood];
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
      overflow="visible"
    >
      {stage >= 5 && (
        <g>
          <circle cx="60" cy="62" r="62" fill="#FFB703" opacity="0.16" />
          <circle cx="60" cy="62" r="50" fill="#FFB703" opacity="0.14" />
        </g>
      )}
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
          <circle cx="46" cy="56" r={mood === 'wow' ? 10 : 8.5} fill="#fff" />
          <circle cx="74" cy="56" r={mood === 'wow' ? 10 : 8.5} fill="#fff" />
          <circle cx={47.5 + p.dx} cy={57 + p.dy} r={p.r} fill={INK} />
          <circle cx={75.5 + p.dx} cy={57 + p.dy} r={p.r} fill={INK} />
          <circle cx={49.5 + p.dx} cy={54.8 + p.dy} r="1.7" fill="#fff" />
          <circle cx={77.5 + p.dx} cy={54.8 + p.dy} r="1.7" fill="#fff" />
        </g>
      )}

      {/* óculos redondos de gênio */}
      <g stroke={INK} strokeWidth="3" fill="#fff" fillOpacity="0.14">
        <circle cx="46" cy="56" r="12.5" />
        <circle cx="74" cy="56" r="12.5" />
        <path d="M58 55 q2 -3 4 0" fill="none" />
      </g>
      <path d="M38 49 q5 -5 11 -3" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />

      {/* acessórios da fase */}
      {stage === 2 && (
        <g>
          <path d="M46 27 v9 q14 7 28 0 v-9" fill="#2A2350" />
          <path d="M34 24 L60 12 L86 24 L60 36Z" fill={INK} />
          <path d="M60 24 L84 25 v13" stroke="#FFB703" strokeWidth="2" strokeLinecap="round" />
          <circle cx="84" cy="40" r="3" fill="#FFB703" />
        </g>
      )}
      {stage === 3 && (
        <g>
          <path d="M34 34 L62 -2 L88 34Z" fill="#4B3FB0" />
          <ellipse cx="61" cy="34" rx="32" ry="6" fill="#3A2F94" />
          <path d="M44 28 Q61 22 78 28" stroke="#FFB703" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M62 8 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" fill="#FFB703" />
        </g>
      )}
      {stage === 4 && (
        <g fill="#FFB703" stroke="#C98A00" strokeWidth="1">
          <ellipse cx="30" cy="40" rx="3.4" ry="7" transform="rotate(-28 30 40)" />
          <ellipse cx="27" cy="52" rx="3.2" ry="6.5" transform="rotate(-8 27 52)" />
          <ellipse cx="38" cy="30" rx="3.2" ry="6.5" transform="rotate(-50 38 30)" />
          <ellipse cx="90" cy="40" rx="3.4" ry="7" transform="rotate(28 90 40)" />
          <ellipse cx="93" cy="52" rx="3.2" ry="6.5" transform="rotate(8 93 52)" />
          <ellipse cx="82" cy="30" rx="3.2" ry="6.5" transform="rotate(50 82 30)" />
        </g>
      )}
      {stage >= 5 && (
        <g>
          <path d="M38 34 L42 12 L52 24 L60 6 L68 24 L78 12 L82 34 Z" fill="#FFB703" stroke="#C98A00" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="60" cy="28" r="2.6" fill="#FF4D6D" />
          <circle cx="48" cy="29" r="2" fill="#3B9DFF" />
          <circle cx="72" cy="29" r="2" fill="#3B9DFF" />
        </g>
      )}

      {/* sobrancelhas: preocupada (ops), curiosa (pensando) e erguidas (uau) */}
      {mood === 'oops' && <path d="M33 41 L50 36 M87 41 L70 36" stroke={INK} strokeWidth="3" strokeLinecap="round" />}
      {mood === 'think' && <path d="M62 38 L80 34" stroke={INK} strokeWidth="3" strokeLinecap="round" />}
      {mood === 'wow' && <path d="M36 37 Q46 31 56 37 M64 37 Q74 31 84 37" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />}

      {/* focinho, bigodes e boca */}
      <ellipse cx="32" cy="72" rx="6" ry="3.4" fill="#FF8AA0" opacity="0.55" />
      <ellipse cx="88" cy="72" rx="6" ry="3.4" fill="#FF8AA0" opacity="0.55" />
      <path d="M56.5 69 l3.5 4 3.5 -4z" fill="#FF8AA0" />
      {mood === 'cheer' ? (
        <path d="M51 75 Q60 90 69 75 Z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      ) : mood === 'wow' ? (
        <ellipse cx="60" cy="79" rx="4.2" ry="5.4" fill={INK} />
      ) : mood === 'oops' ? (
        <path d="M51 80 q4.5 -5 9 0 t9 0" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      ) : mood === 'think' ? (
        <path d="M54 78 h12" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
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
      {mood === 'wow' && (
        <g fill="#FFB703">
          <path d="M12 30 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
          <path d="M104 14 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" />
          <path d="M100 52 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" />
        </g>
      )}
      {mood === 'oops' && <path d="M100 38 q-5 8 0 12 q5 -4 0 -12z" fill="#3B9DFF" />}
      {mood === 'think' && (
        <g fill="#fff" stroke="#8B7BFF" strokeWidth="2">
          <circle cx="98" cy="34" r="2.4" />
          <circle cx="104" cy="24" r="3.4" />
          <circle cx="112" cy="10" r="6" />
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
