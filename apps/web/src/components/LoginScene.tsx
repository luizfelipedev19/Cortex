import { useMemo } from 'react';

/** Gerador determinístico: a cena precisa ser a mesma em toda renderização. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const SPINES = ['#2a2358', '#201a47', '#362d73', '#1a1538', '#3f3680', '#2b2459', '#1f3f4d'];

interface Book {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

function shelfRow(baseY: number, rand: () => number): Book[] {
  const books: Book[] = [];
  let x = -10;
  while (x < 980) {
    const w = 14 + rand() * 20;
    const h = 82 + rand() * 72;
    books.push({
      x,
      y: baseY - h,
      w,
      h,
      fill: SPINES[Math.floor(rand() * SPINES.length)] ?? '#2a2358',
    });
    x += w + (rand() < 0.15 ? 14 + rand() * 18 : 1.5);
  }
  return books;
}

const LEAVES = [
  { x: 770, y: 36, r: -35 },
  { x: 790, y: 92, r: 30 },
  { x: 768, y: 140, r: -55 },
  { x: 796, y: 192, r: 28 },
  { x: 774, y: 244, r: -42 },
  { x: 788, y: 292, r: 18 },
];

const PENS = [
  { x: 770, angle: -16, len: 168 },
  { x: 792, angle: -6, len: 190 },
  { x: 814, angle: 4, len: 176 },
  { x: 836, angle: 12, len: 160 },
  { x: 856, angle: 20, len: 150 },
];

/**
 * Mesa de estudo à noite, desenhada em SVG: estante desfocada, luminária com brilho quente,
 * planta, pilha de livros e porta-canetas. Fica atrás do texto, com um véu azul-petróleo.
 */
export function LoginScene() {
  const rows = useMemo(() => {
    const rand = seeded(7);
    return [shelfRow(250, rand), shelfRow(470, rand)];
  }, []);

  return (
    <svg
      className="auth-scene"
      viewBox="0 0 960 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="ls-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d0a26" />
          <stop offset="1" stopColor="#1a1445" />
        </linearGradient>
        <radialGradient id="ls-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd79a" stopOpacity="0.95" />
          <stop offset="0.3" stopColor="#ffb86b" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffb86b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ls-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd79a" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffd79a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ls-desk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#22343a" />
          <stop offset="1" stopColor="#0a161c" />
        </linearGradient>
        <linearGradient id="ls-leaf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4aa356" />
          <stop offset="1" stopColor="#1f6a3a" />
        </linearGradient>
        <linearGradient id="ls-tint" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0b0825" stopOpacity="0.9" />
          <stop offset="0.55" stopColor="#171244" stopOpacity="0.5" />
          <stop offset="1" stopColor="#171244" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="ls-vignette" cx="0.55" cy="0.45" r="0.8">
          <stop offset="0.55" stopColor="#05031a" stopOpacity="0" />
          <stop offset="1" stopColor="#05031a" stopOpacity="0.7" />
        </radialGradient>
        <pattern id="ls-mesh" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 0 8 8M8 0 0 8" stroke="#6a5fb0" strokeWidth="0.8" />
        </pattern>
        <filter id="ls-blur-bg" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <filter id="ls-blur-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id="ls-blur-soft">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
      </defs>

      <rect width="960" height="900" fill="url(#ls-bg)" />

      {/* Estante ao fundo, fora de foco */}
      <g filter="url(#ls-blur-bg)">
        {rows.map((row, i) => (
          <g key={i}>
            {row.map((b, j) => (
              <rect key={j} x={b.x} y={b.y} width={b.w} height={b.h} rx="1.5" fill={b.fill} />
            ))}
            <rect x="-10" y={i === 0 ? 250 : 470} width="980" height="14" fill="#0a2029" />
          </g>
        ))}
      </g>

      {/* Luz da luminária */}
      <circle cx="830" cy="150" r="270" fill="url(#ls-glow)" filter="url(#ls-blur-glow)" opacity="0.7" />
      <path d="M752 136 L908 136 L1010 640 L650 640 Z" fill="url(#ls-cone)" filter="url(#ls-blur-glow)" />

      {/* Planta pendurada */}
      <path d="M770 -10 C 752 80 806 150 780 306" stroke="#2d6b3f" strokeWidth="2.5" />
      {LEAVES.map((l, i) => (
        <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.r})`}>
          <path d="M0 0 C14 -14 40 -10 50 6 C32 22 8 18 0 0Z" fill="url(#ls-leaf)" />
          <path d="M2 2 L44 6" stroke="#8fd19a" strokeOpacity="0.45" strokeWidth="1" />
        </g>
      ))}

      {/* Luminária */}
      <path d="M829 -10 V70" stroke="#17123a" strokeWidth="3" />
      <path d="M730 138 Q830 38 930 138 Z" fill="#120e30" />
      <path d="M730 138 Q830 38 930 138" stroke="#2a4350" strokeWidth="2" />
      <ellipse cx="830" cy="140" rx="100" ry="11" fill="#ffe2b0" />
      <ellipse cx="830" cy="143" rx="70" ry="6" fill="#fff3d6" opacity="0.9" />

      {/* Mesa */}
      <path d="M0 690 H960 V900 H0 Z" fill="url(#ls-desk)" />
      <path d="M0 690 H960" stroke="#ffd79a" strokeOpacity="0.22" strokeWidth="2" />
      <ellipse cx="830" cy="770" rx="230" ry="26" fill="#ffd79a" opacity="0.12" filter="url(#ls-blur-glow)" />

      {/* Pilha de livros */}
      <g filter="url(#ls-blur-soft)">
        <rect x="232" y="776" width="484" height="50" rx="4" fill="#0f3142" />
        <rect x="244" y="788" width="462" height="26" rx="2" fill="#cdd9d8" opacity="0.5" />
        <rect x="268" y="728" width="436" height="50" rx="4" fill="#133a4d" />
        <rect x="280" y="740" width="414" height="26" rx="2" fill="#cdd9d8" opacity="0.5" />
        <rect x="298" y="682" width="388" height="48" rx="4" fill="#0e2e3d" />
        <rect x="310" y="694" width="366" height="24" rx="2" fill="#cdd9d8" opacity="0.45" />
        <rect x="298" y="682" width="388" height="3" rx="1.5" fill="#ffd79a" opacity="0.25" />
      </g>

      {/* Porta-canetas */}
      {PENS.map((p, i) => (
        <g key={i} transform={`translate(${p.x} 610) rotate(${p.angle})`}>
          <rect x="-3.5" y={-p.len} width="7" height={p.len} rx="3" fill="#0f1f27" />
          <rect x="-1" y={-p.len + 4} width="2" height={p.len * 0.45} fill="#46606b" opacity="0.7" />
          <rect x="-3.5" y={-p.len} width="7" height="14" rx="3" fill="#2b4450" />
        </g>
      ))}
      <path d="M764 604 H866 L858 772 Q815 784 772 772 Z" fill="#0b161c" />
      <path d="M764 604 H866 L858 772 Q815 784 772 772 Z" fill="url(#ls-mesh)" />
      <path d="M764 604 H866" stroke="#4d6772" strokeWidth="3" />

      {/* Véu para o texto e vinheta */}
      <rect width="960" height="900" fill="url(#ls-tint)" />
      <rect width="960" height="900" fill="url(#ls-vignette)" />
    </svg>
  );
}
