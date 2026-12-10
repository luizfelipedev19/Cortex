import { describe, expect, it } from 'vitest';
import { inlineToHtml, parseInline } from './legalFormat';
import { PRIVACY, TERMS } from './legalContent';

describe('parseInline', () => {
  it('separa texto, negrito e lacunas', () => {
    expect(parseInline('a **b** [E-MAIL DO ENCARREGADO] c [não é lacuna]')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'bold', text: 'b' },
      { kind: 'text', text: ' ' },
      { kind: 'todo', text: '[E-MAIL DO ENCARREGADO]' },
      { kind: 'text', text: ' c ' },
      { kind: 'text', text: '[não é lacuna]' },
    ]);
  });
  it('lacuna dentro de negrito continua destacada', () => {
    expect(parseInline('**[CPF OU CNPJ]**')).toEqual([{ kind: 'todo', text: '[CPF OU CNPJ]' }]);
  });
});

describe('inlineToHtml', () => {
  it('escapa HTML', () => {
    expect(inlineToHtml('<script>x</script> **a&b**')).toBe('&lt;script&gt;x&lt;/script&gt; <strong>a&amp;b</strong>');
  });
});

describe('conteúdo jurídico', () => {
  const all = [...PRIVACY.sections, ...TERMS.sections];
  it('seções têm id único por documento e texto', () => {
    for (const doc of [PRIVACY, TERMS]) {
      const ids = doc.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(all.every((s) => s.title && s.blocks.length > 0)).toBe(true);
  });
  it('a política cobre os direitos do art. 18 e o contato', () => {
    const txt = JSON.stringify(PRIVACY);
    for (const k of ['art. 18', 'Baixar meus dados', 'Excluir minha conta', 'ANPD', 'encarregado']) expect(txt).toContain(k);
  });
  it('as lacunas a preencher existem e são reconhecidas', () => {
    const todos = JSON.stringify([PRIVACY, TERMS]).match(/\[[A-ZÀ-Ú0-9 /.,\-ÇÃÕ]+\]/g) ?? [];
    expect(todos.length).toBeGreaterThan(3);
  });
});
