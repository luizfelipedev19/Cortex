import { describe, expect, it } from 'vitest';
import { fitWithin, noteImageError } from './noteImage';

describe('fitWithin', () => {
  it('reduz mantendo a proporção', () => {
    expect(fitWithin(3200, 1600)).toEqual({ w: 1600, h: 800 });
    expect(fitWithin(1000, 4000)).toEqual({ w: 400, h: 1600 });
  });
  it('não amplia imagens pequenas', () => {
    expect(fitWithin(300, 200)).toEqual({ w: 300, h: 200 });
  });
});

describe('noteImageError', () => {
  it('traduz códigos conhecidos e cai num texto genérico', () => {
    expect(noteImageError('image_quota_exceeded')).toContain('limite');
    expect(noteImageError('xyz')).toContain('Não foi possível');
  });
});
