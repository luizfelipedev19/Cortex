import { describe, expect, it } from 'vitest';
import { NOTE_TEMPLATES } from './noteTemplates';
import { extractCards } from './noteCards';

describe('modelos de nota', () => {
  it('ids únicos e corpo preenchido', () => {
    expect(new Set(NOTE_TEMPLATES.map((t) => t.id)).size).toBe(NOTE_TEMPLATES.length);
    for (const t of NOTE_TEMPLATES) {
      expect(t.name).not.toBe('');
      expect(t.bodyMd.length).toBeGreaterThan(40);
    }
  });

  it('o glossário e o resumo já geram sugestões de cards', () => {
    const gloss = NOTE_TEMPLATES.find((t) => t.id === 'glossario')!;
    expect(extractCards(gloss.bodyMd).filter((c) => c.rule === 'definition').length).toBeGreaterThanOrEqual(3);
    const resumo = NOTE_TEMPLATES.find((t) => t.id === 'resumo')!;
    expect(extractCards(resumo.bodyMd).length).toBeGreaterThanOrEqual(2);
  });
});
