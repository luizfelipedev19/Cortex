export type MascotMood = 'happy' | 'cheer' | 'sleepy';

/**
 * Mascote do Cortexo: uma mente-nuvem sorridente de óculos, com uma lâmpada de ideia no topo.
 * Decorativo (aria-hidden): quem precisa do significado lê o texto ao lado.
 */
export function Mascot({ mood = 'happy', size = 120 }: { mood?: MascotMood; size?: number }) {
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
      <ellipse cx="60" cy="109" rx="30" ry="5.5" fill="currentColor" opacity="0.14" />

      {/* lâmpada de ideia */}
      <g>
        <circle cx="60" cy="13" r="9" fill="#FFB703" />
        <rect x="55.5" y="20" width="9" height="5" rx="1.5" fill="#C98A00" />
        <path d="M60 2v-2M48 6l-2-2M72 6l2-2M45 14h-3M75 14h3" stroke="#FFB703" strokeWidth="2" strokeLinecap="round" />
        <path d="M57 14c0-2 1.5-3.5 3-3.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
      </g>

      {/* corpo */}
      <g fill="#9A8CFF">
        <circle cx="42" cy="52" r="23" />
        <circle cx="78" cy="52" r="23" />
        <circle cx="60" cy="40" r="21" />
        <rect x="30" y="54" width="60" height="44" rx="22" />
      </g>
      <path
        d="M52 28 C48 36 54 40 50 48 M72 30 C76 38 70 42 74 50"
        stroke="#6F5CF0"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.7"
      />
      <ellipse cx="44" cy="46" rx="9" ry="5" fill="#fff" opacity="0.22" transform="rotate(-25 44 46)" />

      {/* rosto */}
      {mood === 'sleepy' ? (
        <g stroke="#17132F" strokeWidth="3.5" strokeLinecap="round">
          <path d="M40 68 Q48 74 56 68" />
          <path d="M64 68 Q72 74 80 68" />
        </g>
      ) : (
        <g>
          <circle cx="48" cy="68" r="9.5" fill="#fff" />
          <circle cx="72" cy="68" r="9.5" fill="#fff" />
          <circle cx="49.5" cy="69" r="5" fill="#17132F" />
          <circle cx="73.5" cy="69" r="5" fill="#17132F" />
          <circle cx="51.5" cy="66.5" r="1.8" fill="#fff" />
          <circle cx="75.5" cy="66.5" r="1.8" fill="#fff" />
        </g>
      )}
      {/* óculos de gente esperta */}
      <g stroke="#17132F" strokeWidth="3" fill="#fff" fillOpacity="0.12">
        <circle cx="48" cy="68" r="13" />
        <circle cx="72" cy="68" r="13" />
        <path d="M61 67 Q60 65 59 67" fill="none" />
      </g>
      <ellipse cx="36" cy="82" rx="6" ry="3.6" fill="#FF8A80" opacity="0.55" />
      <ellipse cx="84" cy="82" rx="6" ry="3.6" fill="#FF8A80" opacity="0.55" />
      {mood === 'cheer' ? (
        <path d="M50 80 Q60 96 70 80 Z" fill="#17132F" stroke="#17132F" strokeWidth="2" strokeLinejoin="round" />
      ) : mood === 'sleepy' ? (
        <path d="M56 84 Q60 87 64 84" stroke="#17132F" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path d="M51 81 Q60 91 69 81" stroke="#17132F" strokeWidth="3.5" strokeLinecap="round" />
      )}

      {mood === 'cheer' && (
        <g fill="#FFB703">
          <path d="M16 30 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
          <path d="M100 22 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" />
        </g>
      )}
      {mood === 'sleepy' && (
        <g fill="#3B9DFF" fontFamily="var(--font-display)" fontWeight="800">
          <text x="92" y="38" fontSize="14">
            z
          </text>
          <text x="102" y="26" fontSize="10">
            z
          </text>
        </g>
      )}
    </svg>
  );
}
