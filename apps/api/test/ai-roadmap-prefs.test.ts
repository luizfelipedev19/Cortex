import { describe, expect, it } from 'vitest';
import { normalizePrefs, prefsNote } from '../src/modules/ai/roadmap-quality.js';

const labels = ['Arquitetura de software', 'Back-end PHP', 'Inglês técnico'];

describe('normalizePrefs', () => {
  it('casa o tema do bloco diário com um dos temas e usa o nome dele', () => {
    const p = normalizePrefs({ lane: { theme: 'inglês', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true }, labels);
    expect(p).toEqual({ lane: { theme: 'Inglês técnico', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true });
  });

  it('tema que não existe, valores inválidos e ausentes viram "não pedido"', () => {
    expect(normalizePrefs({ lane: { theme: 'Culinária', minutesPerDay: 20 } }, labels)).toEqual({});
    expect(normalizePrefs({ maxThemesPerWeek: null, reviewEveryWeeks: 'abc', weeklyDeliverable: 'sim' }, labels)).toEqual({});
    expect(normalizePrefs('lixo', labels)).toEqual({});
    expect(normalizePrefs(null, labels)).toEqual({});
  });

  it('mantém os números dentro dos limites', () => {
    const p = normalizePrefs({ lane: { theme: 'PHP', minutesPerDay: 500 }, maxThemesPerWeek: 99, reviewEveryWeeks: 1 }, labels);
    expect(p.lane).toEqual({ theme: 'Back-end PHP', minutesPerDay: 180 });
    expect(p.maxThemesPerWeek).toBe(8);
    expect(p.reviewEveryWeeks).toBe(2);
  });

  it('minutos ausentes no bloco diário viram 20', () => {
    expect(normalizePrefs({ lane: { theme: 'Inglês' } }, labels).lane).toEqual({ theme: 'Inglês técnico', minutesPerDay: 20 });
  });
});

describe('prefsNote', () => {
  it('resume o que foi entendido, ou nada', () => {
    expect(prefsNote({})).toBeNull();
    const n = prefsNote({ lane: { theme: 'Inglês técnico', minutesPerDay: 20 }, maxThemesPerWeek: 2, reviewEveryWeeks: 4, weeklyDeliverable: true })!;
    expect(n).toContain('bloco diário de Inglês técnico (20 min por dia)');
    expect(n).toContain('no máximo 2 temas por semana');
    expect(n).toContain('a cada 4 semanas');
    expect(n).toContain('entregável');
  });
});
