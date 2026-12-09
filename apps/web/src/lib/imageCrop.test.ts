import { describe, expect, it } from 'vitest';
import { coverRect } from './imageCrop';

const base = { dstW: 100, dstH: 100, zoom: 1, x: 0.5, y: 0.5 };

describe('coverRect', () => {
  it('imagem quadrada no quadro quadrado: usa tudo', () => {
    expect(coverRect({ ...base, srcW: 400, srcH: 400 })).toEqual({ sx: 0, sy: 0, sw: 400, sh: 400 });
  });

  it('imagem larga: corta dos lados, centralizado', () => {
    const r = coverRect({ ...base, srcW: 800, srcH: 400 });
    expect(r.sh).toBe(400);
    expect(r.sw).toBe(400);
    expect(r.sx).toBe(200);
    expect(r.sy).toBe(0);
  });

  it('imagem alta: corta em cima e embaixo', () => {
    const r = coverRect({ ...base, srcW: 400, srcH: 800 });
    expect(r.sw).toBe(400);
    expect(r.sh).toBe(400);
    expect(r.sy).toBe(200);
  });

  it('zoom aproxima (recorte menor) e a posição move a janela', () => {
    const r = coverRect({ ...base, srcW: 400, srcH: 400, zoom: 2, x: 0, y: 1 });
    expect(r.sw).toBe(200);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(200);
  });

  it('banner 4:1 sobre foto 3:2 usa a largura toda', () => {
    const r = coverRect({ srcW: 3000, srcH: 2000, dstW: 1200, dstH: 300, zoom: 1, x: 0.5, y: 0.5 });
    expect(r.sw).toBe(3000);
    expect(r.sh).toBe(750);
    expect(r.sy).toBe(625);
  });

  it('zoom < 1 e posições fora de 0..1 são contidos', () => {
    const r = coverRect({ ...base, srcW: 400, srcH: 400, zoom: 0.2, x: -3, y: 9 });
    expect(r.sw).toBe(400);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(0);
  });
});
