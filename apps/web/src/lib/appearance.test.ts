import { describe, expect, it } from 'vitest';
import { ACCENTS, DEFAULTS, OPTIONS, PRESETS, hexToHueSat, hueSatToHex, sanitize } from './appearance';

describe('sanitize', () => {
  it('lixo ou vazio vira o padrão', () => {
    expect(sanitize(null)).toEqual(DEFAULTS);
    expect(sanitize('x')).toEqual(DEFAULTS);
    expect(sanitize({ font: 'comic', size: 'enorme', btn: 3, hoverLift: 'sim' })).toEqual(DEFAULTS);
  });

  it('mantém valores válidos e limita números', () => {
    const a = sanitize({ font: 'serifa', size: 999, bg: 'aurora', accent: 'custom', hue: 400, sat: 1, confetti: false });
    expect(a.font).toBe('serifa');
    expect(a.size).toBe(130);
    expect(a.bg).toBe('aurora');
    expect(a.hue).toBe(360);
    expect(a.sat).toBe(5);
    expect(a.confetti).toBe(false);
  });

  it('preset de cor manda no matiz e na saturação', () => {
    const a = sanitize({ accent: 'oceano', hue: 1, sat: 1 });
    expect(a.hue).toBe(ACCENTS.find((x) => x.id === 'oceano')!.hue);
  });

  it('cor desconhecida volta ao índigo', () => {
    expect(sanitize({ accent: 'verde-limao' }).accent).toBe('indigo');
  });
});

describe('cores', () => {
  it('hex → matiz/saturação', () => {
    expect(hexToHueSat('#ff0000')).toEqual({ hue: 0, sat: 100 });
    expect(hexToHueSat('#0000ff')?.hue).toBe(240);
    expect(hexToHueSat('#808080')?.sat).toBe(5);
    expect(hexToHueSat('vermelho')).toBeNull();
  });

  it('ida e volta mantém o matiz', () => {
    for (const hue of [0, 60, 150, 252, 335]) {
      expect(hexToHueSat(hueSatToHex(hue, 70))?.hue).toBeGreaterThanOrEqual(hue - 2);
      expect(hexToHueSat(hueSatToHex(hue, 70))?.hue).toBeLessThanOrEqual(hue + 2);
    }
  });
});

describe('presets', () => {
  it('todos produzem uma configuração válida', () => {
    for (const p of PRESETS) {
      const a = sanitize({ ...DEFAULTS, ...p.look });
      for (const k of Object.keys(p.look) as (keyof typeof p.look)[]) {
        if (k in OPTIONS) expect(Object.keys(OPTIONS[k as keyof typeof OPTIONS])).toContain(String(a[k]));
      }
    }
  });
});
