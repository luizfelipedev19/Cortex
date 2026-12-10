/** Personalização visual do Cortexo: fica no navegador de quem escolheu e vira atributos/variáveis CSS no <html>. */

export interface Appearance {
  /** Cor do tema: id de um preset ou 'custom' (usa `hue` e `sat`). */
  accent: string;
  hue: number;
  sat: number;
  font: 'padrao' | 'lexend' | 'sistema' | 'serifa' | 'mono';
  heading: 'lexend' | 'texto' | 'serifa' | 'manga';
  /** Tamanho do texto em %. */
  size: number;
  btn: 'solido' | 'plano' | 'contorno' | 'manga';
  btnRadius: 'reto' | 'suave' | 'pilula';
  cardRadius: 'reto' | 'suave' | 'redondo';
  cards: 'borda' | 'sombra' | 'vidro' | 'manga';
  density: 'compacto' | 'normal' | 'amplo';
  bg: 'liso' | 'gradiente' | 'pontos' | 'grade' | 'aurora' | 'tela' | 'linhas';
  side: 'escura' | 'clara' | 'cor';
  motion: 'normal' | 'reduzida';
  hoverLift: boolean;
  confetti: boolean;
  /** Efeitos de anime. */
  sparkle: boolean;
  impact: boolean;
  petals: boolean;
}

export const DEFAULTS: Appearance = {
  accent: 'indigo',
  hue: 252,
  sat: 70,
  font: 'padrao',
  heading: 'lexend',
  size: 100,
  btn: 'solido',
  btnRadius: 'suave',
  cardRadius: 'suave',
  cards: 'borda',
  density: 'normal',
  bg: 'liso',
  side: 'escura',
  motion: 'normal',
  hoverLift: false,
  confetti: true,
  sparkle: false,
  impact: false,
  petals: false,
};

export const ACCENTS: { id: string; label: string; hue: number; sat: number }[] = [
  { id: 'indigo', label: 'Índigo', hue: 252, sat: 70 },
  { id: 'oceano', label: 'Oceano', hue: 200, sat: 80 },
  { id: 'floresta', label: 'Floresta', hue: 150, sat: 60 },
  { id: 'sol', label: 'Pôr do sol', hue: 22, sat: 88 },
  { id: 'rosa', label: 'Rosa', hue: 335, sat: 75 },
  { id: 'grafite', label: 'Grafite', hue: 220, sat: 10 },
  { id: 'vermelho', label: 'Vermelho ringue', hue: 355, sat: 82 },
  { id: 'ciano', label: 'Ciano neon', hue: 185, sat: 90 },
];

export const OPTIONS = {
  font: { padrao: 'Atkinson (legível)', lexend: 'Lexend', sistema: 'Do sistema', serifa: 'Serifada', mono: 'Monoespaçada' },
  heading: { lexend: 'Lexend', texto: 'Igual ao texto', serifa: 'Serifada', manga: 'Impacto (mangá)' },
  btn: { solido: 'Sólido 3D', plano: 'Plano', contorno: 'Só contorno', manga: 'Mangá (contorno e sombra dura)' },
  btnRadius: { reto: 'Reto', suave: 'Suave', pilula: 'Pílula' },
  cardRadius: { reto: 'Reto', suave: 'Suave', redondo: 'Bem redondo' },
  cards: { borda: 'Com borda', sombra: 'Com sombra', vidro: 'Vidro', manga: 'Quadro de mangá' },
  density: { compacto: 'Compacta', normal: 'Normal', amplo: 'Ampla' },
  bg: { liso: 'Liso', gradiente: 'Gradiente', pontos: 'Pontilhado', grade: 'Grade', aurora: 'Aurora animada', tela: 'Retícula de mangá', linhas: 'Linhas de velocidade' },
  side: { escura: 'Escura', clara: 'Clara', cor: 'Cor do tema' },
  motion: { normal: 'Normais', reduzida: 'Reduzidas' },
} as const;

const KEY = 'cortexo:appearance';

const clamp = (n: unknown, min: number, max: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;

function pick<K extends keyof typeof OPTIONS>(v: unknown, key: K, fallback: Appearance[K]): Appearance[K] {
  return typeof v === 'string' && v in OPTIONS[key] ? (v as Appearance[K]) : fallback;
}

/** Aceita qualquer coisa vinda do armazenamento e devolve uma configuração válida (campos ruins voltam ao padrão). */
export function sanitize(raw: unknown): Appearance {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const accent = typeof r.accent === 'string' && (r.accent === 'custom' || ACCENTS.some((a) => a.id === r.accent)) ? r.accent : DEFAULTS.accent;
  const preset = ACCENTS.find((a) => a.id === accent);
  return {
    accent,
    hue: preset ? preset.hue : clamp(r.hue, 0, 360, DEFAULTS.hue),
    sat: preset ? preset.sat : clamp(r.sat, 5, 100, DEFAULTS.sat),
    font: pick(r.font, 'font', DEFAULTS.font),
    heading: pick(r.heading, 'heading', DEFAULTS.heading),
    size: clamp(r.size, 85, 130, DEFAULTS.size),
    btn: pick(r.btn, 'btn', DEFAULTS.btn),
    btnRadius: pick(r.btnRadius, 'btnRadius', DEFAULTS.btnRadius),
    cardRadius: pick(r.cardRadius, 'cardRadius', DEFAULTS.cardRadius),
    cards: pick(r.cards, 'cards', DEFAULTS.cards),
    density: pick(r.density, 'density', DEFAULTS.density),
    bg: pick(r.bg, 'bg', DEFAULTS.bg),
    side: pick(r.side, 'side', DEFAULTS.side),
    motion: pick(r.motion, 'motion', DEFAULTS.motion),
    hoverLift: typeof r.hoverLift === 'boolean' ? r.hoverLift : DEFAULTS.hoverLift,
    confetti: typeof r.confetti === 'boolean' ? r.confetti : DEFAULTS.confetti,
    sparkle: typeof r.sparkle === 'boolean' ? r.sparkle : DEFAULTS.sparkle,
    impact: typeof r.impact === 'boolean' ? r.impact : DEFAULTS.impact,
    petals: typeof r.petals === 'boolean' ? r.petals : DEFAULTS.petals,
  };
}

/** Matiz (0–360) e saturação (0–100) de uma cor `#rrggbb`; cores quase cinza ficam com saturação baixa. */
export function hexToHueSat(hex: string): { hue: number; sat: number } | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { hue: Math.round((h * 60 + 360) % 360), sat: Math.max(5, Math.min(100, Math.round(s * 100))) };
}

export function hueSatToHex(hue: number, sat: number): string {
  const s = sat / 100;
  const l = 0.45;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveAppearance(a: Appearance): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

/** Aplica no <html>: o que é igual ao padrão não deixa atributo, então o visual original continua intacto. */
export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  const set = (name: string, on: boolean, value: string) => (on ? root.setAttribute(name, value) : root.removeAttribute(name));
  const custom = a.accent !== DEFAULTS.accent;
  set('data-accent', custom, a.accent);
  if (custom) {
    root.style.setProperty('--ah', String(a.hue));
    root.style.setProperty('--as', `${a.sat}%`);
  } else {
    root.style.removeProperty('--ah');
    root.style.removeProperty('--as');
  }
  set('data-font', a.font !== DEFAULTS.font, a.font);
  set('data-heading', a.heading !== DEFAULTS.heading, a.heading);
  set('data-btn', a.btn !== DEFAULTS.btn, a.btn);
  set('data-btn-radius', a.btnRadius !== DEFAULTS.btnRadius, a.btnRadius);
  set('data-card-radius', a.cardRadius !== DEFAULTS.cardRadius, a.cardRadius);
  set('data-cards', a.cards !== DEFAULTS.cards, a.cards);
  set('data-density', a.density !== DEFAULTS.density, a.density);
  set('data-bg', a.bg !== DEFAULTS.bg, a.bg);
  set('data-side', a.side !== DEFAULTS.side, a.side);
  set('data-motion', a.motion !== DEFAULTS.motion, a.motion);
  set('data-hover', a.hoverLift, 'lift');
  set('data-sparkle', a.sparkle, 'on');
  set('data-impact', a.impact, 'on');
  set('data-petals', a.petals, 'on');
  syncPetals(a.petals && a.motion !== 'reduzida');
  root.style.fontSize = a.size === 100 ? '' : `${a.size}%`;
}

const PETAL_COUNT = 14;

/** Pétalas de sakura caindo: uma camada fixa, sem clique, criada só enquanto o efeito está ligado. */
function syncPetals(on: boolean): void {
  if (typeof document === 'undefined') return;
  const old = document.getElementById('fx-petals');
  if (!on) {
    old?.remove();
    return;
  }
  if (old) return;
  const layer = document.createElement('div');
  layer.id = 'fx-petals';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < PETAL_COUNT; i++) {
    const p = document.createElement('span');
    p.style.left = `${Math.round(Math.random() * 100)}%`;
    p.style.setProperty('--sz', `${10 + Math.round(Math.random() * 10)}px`);
    p.style.setProperty('--dur', `${9 + Math.round(Math.random() * 9)}s`);
    p.style.setProperty('--delay', `-${Math.round(Math.random() * 14)}s`);
    p.style.setProperty('--drift', `${-60 + Math.round(Math.random() * 120)}px`);
    layer.append(p);
  }
  document.body.append(layer);
}

const SOUNDS = ['ドン!', 'バン!', 'やった!', 'ゴッ!', 'パァッ!', 'キラッ!'];

/** Explosão de impacto (com onomatopeia) no ponto do clique em botões principais; só com o efeito ligado. */
export function installEffects(): void {
  if (typeof document === 'undefined') return;
  document.addEventListener('click', (e) => {
    const root = document.documentElement;
    if (root.getAttribute('data-impact') !== 'on' || root.getAttribute('data-motion') === 'reduzida') return;
    const target = e.target instanceof Element ? e.target.closest('button.primary, a.button.primary, .auth-submit') : null;
    if (!target) return;
    const burst = document.createElement('div');
    burst.className = 'fx-burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.style.left = `${e.clientX}px`;
    burst.style.top = `${e.clientY}px`;
    const word = document.createElement('b');
    word.textContent = SOUNDS[Math.floor(Math.random() * SOUNDS.length)]!;
    burst.append(word);
    document.body.append(burst);
    window.setTimeout(() => burst.remove(), 650);
  });
}

export type ThemeMode = 'auto' | 'light' | 'dark';
const THEME_KEY = 'cortex:theme';

export function loadMode(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function applyMode(mode: ThemeMode): void {
  if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = mode;
  try {
    if (mode === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* sem armazenamento */
  }
}

/** Combinações prontas: um clique troca tudo. */
export const PRESETS: { id: string; label: string; hint: string; mode: ThemeMode; look: Partial<Appearance> }[] = [
  { id: 'padrao', label: 'Cortexo padrão', hint: 'Índigo, botões 3D e cartões com borda.', mode: 'auto', look: {} },
  {
    id: 'shonen',
    label: 'Anime · Shonen',
    hint: 'Laranja de ação, quadros de mangá, linhas de velocidade e explosão ao clicar.',
    mode: 'light',
    look: { accent: 'sol', bg: 'linhas', btn: 'manga', btnRadius: 'reto', cards: 'manga', cardRadius: 'reto', heading: 'manga', impact: true },
  },
  {
    id: 'ringue',
    label: 'Anime · Ringue',
    hint: 'Escuro com vermelho, retícula de mangá e golpes de impacto.',
    mode: 'dark',
    look: { accent: 'vermelho', bg: 'tela', btn: 'manga', btnRadius: 'reto', cards: 'manga', cardRadius: 'reto', heading: 'manga', impact: true, side: 'escura' },
  },
  {
    id: 'sakura',
    label: 'Anime · Sakura',
    hint: 'Rosa suave, pétalas caindo, brilhos e cantos bem redondos.',
    mode: 'light',
    look: { accent: 'rosa', bg: 'gradiente', cards: 'sombra', cardRadius: 'redondo', btnRadius: 'pilula', sparkle: true, petals: true, side: 'clara' },
  },
  {
    id: 'toquio',
    label: 'Anime · Tóquio neon',
    hint: 'Ciano neon no escuro, grade, vidro e brilhos.',
    mode: 'dark',
    look: { accent: 'ciano', bg: 'grade', cards: 'vidro', btnRadius: 'suave', sparkle: true, hoverLift: true, side: 'escura' },
  },
  {
    id: 'slice',
    label: 'Anime · Slice of life',
    hint: 'Azul calmo, pontilhado, cantos redondos e brilhos discretos.',
    mode: 'light',
    look: { accent: 'oceano', bg: 'pontos', cards: 'sombra', cardRadius: 'redondo', btnRadius: 'pilula', font: 'lexend', sparkle: true, density: 'amplo' },
  },
  {
    id: 'noite',
    label: 'Noite neon',
    hint: 'Escuro, rosa, fundo aurora e botões em pílula.',
    mode: 'dark',
    look: { accent: 'rosa', bg: 'aurora', btnRadius: 'pilula', cardRadius: 'redondo', cards: 'vidro', side: 'escura', hoverLift: true },
  },
  {
    id: 'papel',
    label: 'Papel',
    hint: 'Claro, serifado, grafite, tudo plano e sóbrio.',
    mode: 'light',
    look: { accent: 'grafite', font: 'serifa', heading: 'serifa', btn: 'plano', btnRadius: 'reto', cardRadius: 'reto', side: 'clara', bg: 'liso', motion: 'reduzida' },
  },
  {
    id: 'oceano',
    label: 'Oceano calmo',
    hint: 'Azul, gradiente suave e cartões com sombra.',
    mode: 'light',
    look: { accent: 'oceano', bg: 'gradiente', cards: 'sombra', side: 'cor', density: 'amplo' },
  },
  {
    id: 'divertido',
    label: 'Divertido',
    hint: 'Pôr do sol, bem redondo, pontilhado e com confete.',
    mode: 'light',
    look: { accent: 'sol', bg: 'pontos', btnRadius: 'pilula', cardRadius: 'redondo', hoverLift: true, size: 105 },
  },
  {
    id: 'foco',
    label: 'Foco total',
    hint: 'Compacto, sem animações e sem distrações.',
    mode: 'auto',
    look: { accent: 'floresta', density: 'compacto', btn: 'plano', motion: 'reduzida', confetti: false, bg: 'liso', side: 'clara' },
  },
];
