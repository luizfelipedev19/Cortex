import { describe, expect, it } from 'vitest';
import { clozeBack, clozeFront, clozeNumbers } from './cloze.js';

const CAPITAL = 'A capital da {{c2::França}} é {{c1::Paris}}.';

describe('clozeNumbers (ADR 0002 §Cloze)', () => {
  it('devolve [] quando não há lacunas', () => {
    expect(clozeNumbers('texto sem lacuna nenhuma')).toEqual([]);
    expect(clozeNumbers('')).toEqual([]);
  });

  it('ignora sintaxe malformada', () => {
    expect(clozeNumbers('{{c1:x}} {{c::y}} {c1::z} {{d1::w}}')).toEqual([]);
  });

  it('devolve os N em ordem crescente', () => {
    expect(clozeNumbers('{{c3::a}} {{c1::b}} {{c2::c}}')).toEqual([1, 2, 3]);
  });

  it('ordena numericamente, não lexicograficamente', () => {
    expect(clozeNumbers('{{c10::a}} {{c2::b}} {{c1::c}}')).toEqual([1, 2, 10]);
  });

  it('não repete N de lacunas repetidas', () => {
    expect(clozeNumbers('{{c1::a}} {{c2::b}} {{c1::c}} {{c2::d::dica}}')).toEqual([1, 2]);
  });

  it('reconhece lacunas com dica e multilinha', () => {
    expect(clozeNumbers('{{c1::linha 1\nlinha 2::dica}}')).toEqual([1]);
  });

  it('é estável em chamadas repetidas (regex /g sem estado vazado)', () => {
    const md = '{{c1::a}} {{c2::b}}';
    expect(clozeNumbers(md)).toEqual([1, 2]);
    expect(clozeNumbers(md)).toEqual([1, 2]);
    expect(clozeNumbers(md)).toEqual([1, 2]);
  });
});

describe('clozeFront (ADR 0002 §Cloze)', () => {
  it('troca a lacuna alvo por **[...]** e mostra as outras como texto puro', () => {
    expect(clozeFront(CAPITAL, 1)).toBe('A capital da França é **[...]**.');
    expect(clozeFront(CAPITAL, 2)).toBe('A capital da **[...]** é Paris.');
  });

  it('usa a dica quando houver', () => {
    expect(clozeFront('Capital: {{c1::Paris::cidade}}', 1)).toBe('Capital: **[cidade]**');
  });

  it('em lacuna não-alvo com dica mostra só a resposta, sem a dica', () => {
    expect(clozeFront('{{c1::Paris::cidade}} e {{c2::Lyon}}', 2)).toBe('Paris e **[...]**');
  });

  it('esconde todas as ocorrências do mesmo cN', () => {
    expect(clozeFront('{{c1::a}}, {{c2::b}}, {{c1::c::d}}', 1)).toBe('**[...]**, b, **[d]**');
  });

  it('é não-guloso: duas lacunas na mesma linha não se fundem', () => {
    expect(clozeFront('{{c1::a}} meio {{c1::b}}', 1)).toBe('**[...]** meio **[...]**');
  });

  it('não confunde c1 com c10', () => {
    expect(clozeFront('{{c1::um}} {{c10::dez}}', 1)).toBe('**[...]** dez');
    expect(clozeFront('{{c1::um}} {{c10::dez}}', 10)).toBe('um **[...]**');
  });

  it('preserva texto fora das lacunas, inclusive multilinha e markdown', () => {
    const md = '# Título\n\n- item {{c1::x}}\n- outro\n\n```\ncódigo\n```\n';
    expect(clozeFront(md, 1)).toBe('# Título\n\n- item **[...]**\n- outro\n\n```\ncódigo\n```\n');
  });

  it('lacuna alvo com resposta multilinha vira **[...]**', () => {
    expect(clozeFront('a {{c1::l1\nl2}} b', 1)).toBe('a **[...]** b');
  });

  it('sem lacunas devolve o texto intacto', () => {
    expect(clozeFront('nada aqui\nnem aqui', 1)).toBe('nada aqui\nnem aqui');
  });

  it('com N inexistente mostra todas as respostas como texto', () => {
    expect(clozeFront(CAPITAL, 5)).toBe('A capital da França é Paris.');
  });

  it('é estável em chamadas repetidas', () => {
    expect(clozeFront(CAPITAL, 1)).toBe(clozeFront(CAPITAL, 1));
  });
});

describe('clozeBack (ADR 0002 §Cloze)', () => {
  it('mostra a resposta alvo em negrito e as outras como texto', () => {
    expect(clozeBack(CAPITAL, 1)).toBe('A capital da França é **Paris**.');
    expect(clozeBack(CAPITAL, 2)).toBe('A capital da **França** é Paris.');
  });

  it('descarta a dica no verso (alvo e não-alvo)', () => {
    expect(clozeBack('{{c1::Paris::cidade}} e {{c2::Lyon::outra}}', 1)).toBe('**Paris** e Lyon');
  });

  it('destaca todas as ocorrências do mesmo cN', () => {
    expect(clozeBack('{{c1::a}}, {{c2::b}}, {{c1::c::d}}', 1)).toBe('**a**, b, **c**');
  });

  it('não confunde c1 com c10', () => {
    expect(clozeBack('{{c1::um}} {{c10::dez}}', 10)).toBe('um **dez**');
  });

  it('preserva resposta e texto multilinha', () => {
    expect(clozeBack('topo\n{{c1::l1\nl2}}\nfim', 1)).toBe('topo\n**l1\nl2**\nfim');
  });

  it('sem lacunas devolve o texto intacto', () => {
    expect(clozeBack('nada aqui', 1)).toBe('nada aqui');
  });

  it('com N inexistente mostra todas as respostas como texto', () => {
    expect(clozeBack(CAPITAL, 5)).toBe('A capital da França é Paris.');
  });
});
