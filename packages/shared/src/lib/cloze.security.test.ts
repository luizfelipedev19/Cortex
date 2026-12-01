import { describe, expect, it } from 'vitest';
import { clozeBack, clozeFront, clozeNumbers } from './cloze.js';

// Contrato do scanner linear: a regex antiga travava ~104 s com entradas como estas (ReDoS).
const ADVERSARIAL: Array<[string, string]> = [
  ["'{{c1::'.repeat(3333)", '{{c1::'.repeat(3333)],
  ["'{{c1::a::'.repeat(2000)", '{{c1::a::'.repeat(2000)],
  ["'{{c1::' + ':'.repeat(19994)", '{{c1::' + ':'.repeat(19994)],
  ["'{{c1::'.repeat(1500) + '}}'", '{{c1::'.repeat(1500) + '}}'],
  ["'{{c1::x::y'.repeat(1800)", '{{c1::x::y'.repeat(1800)],
  ['20k de "{"', '{'.repeat(20_000)],
  ['20k de "{{c1::}"', '{{c1::}'.repeat(Math.floor(20_000 / 7))],
];

const BUDGET_MS = 200;

function timed<T>(fn: () => T): { ms: number; value: T } {
  // Date.now: o pacote shared não carrega @types/node (sem `performance` global no tsconfig).
  const t0 = Date.now();
  const value = fn();
  return { ms: Date.now() - t0, value };
}

describe('cloze: desempenho linear (entradas adversariais ≤ 20.000 chars)', () => {
  it.each(ADVERSARIAL)('%s termina em < 200 ms em cada função', (_label: string, md: string) => {
    expect(md.length).toBeLessThanOrEqual(20_000);
    const n = timed(() => clozeNumbers(md));
    const f = timed(() => clozeFront(md, 1));
    const b = timed(() => clozeBack(md, 1));
    expect(n.ms, 'clozeNumbers').toBeLessThan(BUDGET_MS);
    expect(f.ms, 'clozeFront').toBeLessThan(BUDGET_MS);
    expect(b.ms, 'clozeBack').toBeLessThan(BUDGET_MS);
  }, 10_000);

  it.each(ADVERSARIAL.filter(([l]) => !l.includes("+ '}}'")))(
    '%s não tem "}}": nenhuma lacuna e texto intacto',
    (_label: string, md: string) => {
      expect(clozeNumbers(md)).toEqual([]);
      expect(clozeFront(md, 1)).toBe(md);
      expect(clozeBack(md, 1)).toBe(md);
    },
    10_000,
  );

  it("'{{c1::'.repeat(1500) + '}}' tem um '}}' depois: forma a lacuna c1", () => {
    expect(clozeNumbers('{{c1::'.repeat(1500) + '}}')).toEqual([1]);
  });
});

describe('cloze: N válido é 1..999', () => {
  it.each(['{{c0::x}}', '{{c1000::x}}', '{{c1000000000000000000000::x}}'])(
    '%s não é lacuna e fica literal',
    (md: string) => {
      expect(clozeNumbers(md)).toEqual([]);
      expect(clozeFront(md, 1)).toBe(md);
      expect(clozeBack(md, 1)).toBe(md);
      expect(clozeFront(md, 0)).toBe(md);
      expect(clozeBack(md, 1000)).toBe(md);
    },
  );

  it('{{c999::x}} é lacuna', () => {
    expect(clozeNumbers('{{c999::x}}')).toEqual([999]);
    expect(clozeFront('a {{c999::x}} b', 999)).toBe('a **[...]** b');
    expect(clozeBack('a {{c999::x}} b', 999)).toBe('a **x** b');
  });

  it('{{c1::x}} e {{c12::y}} são lacunas', () => {
    expect(clozeNumbers('{{c1::x}} {{c12::y}}')).toEqual([1, 12]);
    expect(clozeFront('{{c1::x}} {{c12::y}}', 12)).toBe('x **[...]**');
  });

  it('lacuna inválida não impede as válidas ao redor', () => {
    const md = '{{c0::a}} {{c1::b}} {{c1000::c}} {{c1000000000000000000000::d}} {{c2::e}}';
    expect(clozeNumbers(md)).toEqual([1, 2]);
    expect(clozeFront(md, 1)).toBe(
      '{{c0::a}} **[...]** {{c1000::c}} {{c1000000000000000000000::d}} e',
    );
    expect(clozeBack(md, 2)).toBe('{{c0::a}} b {{c1000::c}} {{c1000000000000000000000::d}} **e**');
  });
});

describe('cloze: semântica preservada', () => {
  it('a resposta termina no primeiro "::" antes do "}}"; o resto até "}}" é a dica', () => {
    const md = '{{c1::a::b::c}}';
    expect(clozeNumbers(md)).toEqual([1]);
    expect(clozeFront(md, 1)).toBe('**[b::c]**');
    expect(clozeBack(md, 1)).toBe('**a**');
    expect(clozeFront(md, 2)).toBe('a');
  });

  it('"::" depois do "}}" não vira dica', () => {
    const md = '{{c1::a}} x::y }}';
    expect(clozeFront(md, 1)).toBe('**[...]** x::y }}');
    expect(clozeBack(md, 1)).toBe('**a** x::y }}');
  });

  it('multilinha na resposta e na dica', () => {
    const md = 'topo {{c1::l1\nl2::d1\nd2}} fim';
    expect(clozeNumbers(md)).toEqual([1]);
    expect(clozeFront(md, 1)).toBe('topo **[d1\nd2]** fim');
    expect(clozeBack(md, 1)).toBe('topo **l1\nl2** fim');
  });

  it('sem "}}" depois não há lacuna: texto intacto', () => {
    const md = 'antes {{c1::sem fechar';
    expect(clozeNumbers(md)).toEqual([]);
    expect(clozeFront(md, 1)).toBe(md);
    expect(clozeBack(md, 1)).toBe(md);
  });

  it('lacuna fechada seguida de outra sem fechar', () => {
    const md = '{{c1::a}} e {{c2::b';
    expect(clozeNumbers(md)).toEqual([1]);
    expect(clozeFront(md, 1)).toBe('**[...]** e {{c2::b');
    expect(clozeBack(md, 2)).toBe('a e {{c2::b');
  });

  it('duas lacunas adjacentes', () => {
    const md = '{{c1::a}}{{c2::b}}';
    expect(clozeNumbers(md)).toEqual([1, 2]);
    expect(clozeFront(md, 1)).toBe('**[...]**b');
    expect(clozeFront(md, 2)).toBe('a**[...]**');
    expect(clozeBack(md, 2)).toBe('a**b**');
  });

  it('lacuna com "{{" dentro da resposta', () => {
    const md = 'x {{c1::a{{b}} y';
    expect(clozeNumbers(md)).toEqual([1]);
    expect(clozeFront(md, 1)).toBe('x **[...]** y');
    expect(clozeBack(md, 1)).toBe('x **a{{b** y');
  });

  it('"}}" sozinho no texto fica literal', () => {
    expect(clozeNumbers('só }} aqui')).toEqual([]);
    expect(clozeFront('só }} aqui', 1)).toBe('só }} aqui');
    const md = 'fim }} e {{c1::a}}';
    expect(clozeFront(md, 1)).toBe('fim }} e **[...]**');
    expect(clozeBack(md, 1)).toBe('fim }} e **a**');
  });

  it('frente: alvo vira **[...]** ou **[dica]**; não-alvo mostra só a resposta', () => {
    const md = '{{c1::Paris::cidade}} {{c2::Lyon}} {{c1::Nice}} {{c3::Lille::norte}}';
    expect(clozeFront(md, 1)).toBe('**[cidade]** Lyon **[...]** Lille');
    expect(clozeFront(md, 3)).toBe('Paris Lyon Nice **[norte]**');
  });

  it('verso: alvo vira **resposta**; não-alvo só a resposta', () => {
    const md = '{{c1::Paris::cidade}} {{c2::Lyon}} {{c1::Nice}}';
    expect(clozeBack(md, 1)).toBe('**Paris** Lyon **Nice**');
    expect(clozeBack(md, 2)).toBe('Paris **Lyon** Nice');
  });

  it('determinístico em chamadas repetidas', () => {
    const md = '{{c2::b::h}} {{c1::a}} {{c0::z}} {{c1::c';
    const first = [clozeNumbers(md), clozeFront(md, 1), clozeBack(md, 2)];
    for (let i = 0; i < 5; i++) {
      expect([clozeNumbers(md), clozeFront(md, 1), clozeBack(md, 2)]).toEqual(first);
    }
    expect(first).toEqual([[1, 2], 'b **[...]** {{c0::z}} {{c1::c', '**b** a {{c0::z}} {{c1::c']);
  });
});
