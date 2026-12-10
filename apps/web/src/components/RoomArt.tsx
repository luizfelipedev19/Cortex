import type { ReactNode } from 'react';
import type { RoomLayout, RoomSlot } from '@cortex/shared';
import { Mascot } from './Mascot';

const INK = '#17132F';

/** Cada item é desenhado numa caixa de 48×48; o espaço decide onde ela fica na sala. */
const ART: Record<string, ReactNode> = {
  poster: (
    <g>
      <rect x="6" y="2" width="36" height="44" rx="3" fill="#2A2350" stroke={INK} strokeWidth="2" />
      <circle cx="24" cy="24" r="9" fill="#8B7BFF" opacity="0.8" />
      <ellipse cx="24" cy="24" rx="16" ry="4.5" fill="none" stroke="#FFB703" strokeWidth="2" transform="rotate(-20 24 24)" />
      <circle cx="13" cy="11" r="1.4" fill="#fff" />
      <circle cx="36" cy="38" r="1.4" fill="#fff" />
      <circle cx="35" cy="12" r="1" fill="#fff" />
    </g>
  ),
  diploma: (
    <g>
      <rect x="4" y="8" width="40" height="32" rx="2" fill="#B8791F" stroke={INK} strokeWidth="2" />
      <rect x="9" y="13" width="30" height="22" fill="#FFF6DA" />
      <path d="M14 19 h20 M14 24 h20 M14 29 h11" stroke="#8B7BFF" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="31" r="4" fill="#FF4D6D" />
    </g>
  ),
  blackboard: (
    <g>
      <rect x="2" y="6" width="44" height="34" rx="2" fill="#1F4D3A" stroke="#B8791F" strokeWidth="3" />
      <path d="M9 16 h14 M9 23 q5 -8 10 0 t10 0 M28 14 l8 8 M36 14 l-8 8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.9" />
      <text x="10" y="35" fontSize="8" fill="#FFB703" fontFamily="var(--font-display)">E=mc²</text>
    </g>
  ),
  books: (
    <g>
      <rect x="6" y="32" width="36" height="9" rx="2" fill="#FF8AA0" stroke={INK} strokeWidth="1.6" />
      <rect x="9" y="23" width="32" height="9" rx="2" fill="#3B9DFF" stroke={INK} strokeWidth="1.6" />
      <rect x="7" y="14" width="30" height="9" rx="2" fill="#FFB703" stroke={INK} strokeWidth="1.6" />
    </g>
  ),
  globe: (
    <g>
      <path d="M14 42 h20 M24 36 v6" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="21" r="15" fill="#3B9DFF" stroke={INK} strokeWidth="2" />
      <path d="M14 15 q6 -3 8 3 q-3 5 2 7 q5 -2 7 3 M30 11 q4 4 2 8" fill="#7BD88F" stroke="#3B9D5F" strokeWidth="1.5" />
    </g>
  ),
  trophy: (
    <g>
      <path d="M14 6 h20 v12 q0 11 -10 12 q-10 -1 -10 -12z" fill="#FFB703" stroke="#C98A00" strokeWidth="2" />
      <path d="M14 10 q-8 0 -6 8 q2 5 7 5 M34 10 q8 0 6 8 q-2 5 -7 5" fill="none" stroke="#C98A00" strokeWidth="2.4" />
      <rect x="21" y="30" width="6" height="7" fill="#C98A00" />
      <rect x="14" y="37" width="20" height="6" rx="2" fill="#8B5E0A" />
      <path d="M24 11 l1.8 3.6 4 .6 -2.9 2.8 .7 4 -3.6 -1.9 -3.6 1.9 .7 -4 -2.9 -2.8 4 -.6z" fill="#FFF6DA" />
    </g>
  ),
  crystal: (
    <g>
      <path d="M24 2 L38 16 L30 42 H18 L10 16Z" fill="#9A8CFF" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 2 L30 16 L24 42 L18 16Z" fill="#CFC7FF" opacity="0.8" />
      <path d="M10 16 H38" stroke={INK} strokeWidth="1.6" />
      <path d="M40 6 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#FFB703" />
    </g>
  ),
  plant: (
    <g>
      <path d="M12 30 h24 l-3 14 h-18z" fill="#D9744A" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 30 q-12 -4 -12 -18 q10 2 12 18 M24 30 q12 -4 12 -18 q-10 2 -12 18 M24 30 q0 -12 0 -26" fill="#3B9D5F" stroke="#2A7A47" strokeWidth="1.5" />
    </g>
  ),
  armchair: (
    <g>
      <path d="M8 18 q0 -12 16 -12 t16 12 v14 h-32z" fill="#FF8AA0" stroke={INK} strokeWidth="2" />
      <rect x="2" y="22" width="9" height="20" rx="4" fill="#E86A86" stroke={INK} strokeWidth="2" />
      <rect x="37" y="22" width="9" height="20" rx="4" fill="#E86A86" stroke={INK} strokeWidth="2" />
      <rect x="10" y="28" width="28" height="12" rx="4" fill="#FFB3C2" stroke={INK} strokeWidth="2" />
    </g>
  ),
  telescope: (
    <g>
      <path d="M24 28 L12 44 M24 28 L36 44 M24 28 V44" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <g transform="rotate(-28 24 24)">
        <rect x="6" y="17" width="34" height="10" rx="3" fill="#8B7BFF" stroke={INK} strokeWidth="2" />
        <rect x="36" y="15" width="8" height="14" rx="2" fill="#FFB703" stroke={INK} strokeWidth="2" />
      </g>
    </g>
  ),
  lamp: (
    <g>
      <path d="M10 44 h20 M20 44 V28 L32 14" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M26 6 L42 14 L34 24 Z" fill="#FFB703" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M32 26 l8 14 h-14z" fill="#FFE9A8" opacity="0.5" />
    </g>
  ),
  laptop: (
    <g>
      <rect x="8" y="10" width="32" height="22" rx="2.5" fill="#2A2350" stroke={INK} strokeWidth="2" />
      <rect x="12" y="14" width="24" height="14" fill="#3B9DFF" opacity="0.85" />
      <path d="M15 19 h12 M15 23 h8" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3 34 h42 l-3 6 H6z" fill="#B8ADFF" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    </g>
  ),
  hourglass: (
    <g>
      <path d="M12 4 h24 M12 44 h24" stroke="#8B5E0A" strokeWidth="4" strokeLinecap="round" />
      <path d="M15 6 h18 q0 14 -9 18 q-9 -4 -9 -18z M15 42 h18 q0 -14 -9 -18 q-9 4 -9 18z" fill="#FFE9A8" stroke="#C98A00" strokeWidth="2" />
      <path d="M18 40 h12 q-2 -7 -6 -9 q-4 2 -6 9z" fill="#FFB703" />
    </g>
  ),
  moon: (
    <g>
      <rect x="2" y="2" width="44" height="44" rx="4" fill="#1B1747" stroke={INK} strokeWidth="2" />
      <path d="M30 10 a14 14 0 1 0 8 24 a11 11 0 1 1 -8 -24z" fill="#FFE9A8" />
      <circle cx="12" cy="12" r="1.3" fill="#fff" />
      <circle cx="38" cy="38" r="1.3" fill="#fff" />
    </g>
  ),
  stars: (
    <g>
      <rect x="2" y="2" width="44" height="44" rx="4" fill="#15123A" stroke={INK} strokeWidth="2" />
      <path d="M14 12 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z M33 24 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#FFB703" />
      <circle cx="30" cy="10" r="1.4" fill="#fff" />
      <circle cx="12" cy="34" r="1.4" fill="#fff" />
      <circle cx="40" cy="40" r="1.2" fill="#fff" />
      <circle cx="22" cy="26" r="1" fill="#fff" />
    </g>
  ),
  aurora: (
    <g>
      <rect x="2" y="2" width="44" height="44" rx="4" fill="#0E1A3A" stroke={INK} strokeWidth="2" />
      <path d="M2 30 q10 -22 20 -6 t24 -14 v30 h-44z" fill="#3BD9A0" opacity="0.65" />
      <path d="M2 38 q12 -16 22 -4 t22 -10 v22 h-44z" fill="#8B7BFF" opacity="0.7" />
      <circle cx="12" cy="10" r="1.2" fill="#fff" />
      <circle cx="36" cy="8" r="1.2" fill="#fff" />
    </g>
  ),
  portal: (
    <g>
      <rect x="2" y="2" width="44" height="44" rx="4" fill="#0B0824" stroke={INK} strokeWidth="2" />
      <circle cx="24" cy="24" r="16" fill="none" stroke="#FFB703" strokeWidth="3" />
      <circle cx="24" cy="24" r="11" fill="none" stroke="#8B7BFF" strokeWidth="3" />
      <circle cx="24" cy="24" r="6" fill="none" stroke="#3B9DFF" strokeWidth="3" />
      <circle cx="24" cy="24" r="2.2" fill="#fff" />
    </g>
  ),
};

/** Posição e escala de cada espaço na sala (viewBox 240×170). */
const PLACE: Record<RoomSlot, { x: number; y: number; s: number }> = {
  wall: { x: 26, y: 12, s: 0.9 },
  shelf: { x: 40, y: 56, s: 0.72 },
  floor: { x: 20, y: 100, s: 1.1 },
  desk: { x: 176, y: 78, s: 0.8 },
  window: { x: 160, y: 12, s: 1.15 },
};

export function RoomItemArt({ id, size = 48 }: { id: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {ART[id]}
    </svg>
  );
}

/** A sala do Gato Gênio: parede, piso, estante, mesa e janela com o que a pessoa escolheu, e o gato na fase do nível. */
export function Room({ layout, stage, label }: { layout: RoomLayout; stage: number; label: string }) {
  const placed = (Object.entries(layout) as [RoomSlot, string | null | undefined][]).filter(([, id]) => id && ART[id]);
  return (
    <svg className="room" viewBox="0 0 240 170" role="img" aria-label={label}>
      <rect width="240" height="170" fill="#EDE8FF" />
      <rect y="122" width="240" height="48" fill="#CDBFA0" />
      <path d="M0 122 H240" stroke="#B8A57F" strokeWidth="3" />
      <rect x="22" y="90" width="58" height="6" rx="2" fill="#B8791F" stroke={INK} strokeWidth="1.5" />
      <rect x="150" y="116" width="84" height="7" rx="2" fill="#B8791F" stroke={INK} strokeWidth="1.5" />
      <path d="M160 123 v28 M226 123 v28" stroke="#8B5E0A" strokeWidth="4" strokeLinecap="round" />
      {placed.map(([slot, id]) => {
        const p = PLACE[slot];
        return (
          <g key={slot} transform={`translate(${p.x} ${p.y}) scale(${p.s})`}>
            {ART[id!]}
          </g>
        );
      })}
      <g transform="translate(78 46) scale(0.72)">
        <Mascot size={120} stage={stage} mood="happy" />
      </g>
    </svg>
  );
}
