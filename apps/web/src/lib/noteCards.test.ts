import { describe, expect, it } from 'vitest';
import { extractCards } from './noteCards';

describe('extractCards', () => {
  it('definições "Termo: texto" viram cards básicos', () => {
    const c = extractCards('- **Idempotência**: repetir a operação dá o mesmo resultado.\nSaga — sequência de transações locais com compensação.');
    expect(c.map((x) => [x.rule, x.frontMd])).toEqual([
      ['definition', 'O que é: Idempotência?'],
      ['definition', 'O que é: Saga?'],
    ]);
    expect(c[0]!.backMd).toBe('repetir a operação dá o mesmo resultado.');
  });

  it('frase com termo em negrito vira lacuna', () => {
    const c = extractCards('O protocolo **TCP** garante entrega ordenada dos pacotes na rede.');
    expect(c).toEqual([{ type: 'cloze', rule: 'bold', frontMd: 'O protocolo {{c1::TCP}} garante entrega ordenada dos pacotes na rede.', backMd: '' }]);
  });

  it('título seguido de lista vira "quais são…"', () => {
    const c = extractCards('## Níveis de isolamento\n- Read uncommitted\n- Read committed\n- Repeatable read\n- Serializable\n');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ rule: 'list', frontMd: 'Quais são os pontos de “Níveis de isolamento”?' });
    expect(c[0]!.backMd.split('\n')).toHaveLength(4);
  });

  it('ignora código, avisos e textos curtos; não repete', () => {
    const md = '```\nchave: valor de configuração qualquer\n```\nNota: isto é só uma observação comprida.\nOlá **mundo**\nTermo: definição longa o bastante\nTermo: definição longa o bastante';
    expect(extractCards(md).map((x) => x.frontMd)).toEqual(['O que é: Termo?']);
  });

  it('nota vazia não gera nada', () => {
    expect(extractCards('')).toEqual([]);
  });
});
