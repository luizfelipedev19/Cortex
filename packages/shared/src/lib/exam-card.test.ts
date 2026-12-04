import { describe, expect, it } from 'vitest';
import { examItemToCardMd } from './exam-card.js';

// ADR 0004 §API "POST /exams/:id/cards": front = enunciado + opções `A) …` na ordem congelada;
// back = `**Resposta:** A, C` + explicação.

const opts = (...texts: string[]) => texts.map((textMd, i) => ({ id: `o${i}`, textMd }));

describe('examItemToCardMd', () => {
  it('front = enunciado + linha em branco + uma linha por opção com letra, na ordem recebida', () => {
    const r = examItemToCardMd({
      statementMd: 'Qual serviço?',
      options: opts('S3', 'EC2', 'Lambda'),
      correctIds: ['o1'],
      explanationMd: '',
    });
    expect(r.frontMd).toBe('Qual serviço?\n\nA) S3\nB) EC2\nC) Lambda');
  });

  it('back com uma correta e explicação', () => {
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: opts('x', 'y', 'z'),
      correctIds: ['o2'],
      explanationMd: 'Porque **z**.',
    });
    expect(r.backMd).toBe('**Resposta:** C\n\nPorque **z**.');
  });

  it('várias corretas: letras na ordem EXIBIDA, não na ordem de correctIds', () => {
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: opts('a', 'b', 'c', 'd'),
      correctIds: ['o2', 'o0'],
      explanationMd: '',
    });
    expect(r.backMd).toBe('**Resposta:** A, C');
  });

  it('a letra segue a posição exibida, não o id: opções embaralhadas', () => {
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: [
        { id: 'zz', textMd: 'primeira' },
        { id: 'aa', textMd: 'segunda' },
        { id: 'mm', textMd: 'terceira' },
      ],
      correctIds: ['aa'],
      explanationMd: '',
    });
    expect(r.frontMd).toBe('Q\n\nA) primeira\nB) segunda\nC) terceira');
    expect(r.backMd).toBe('**Resposta:** B');
  });

  it('explicação vazia ou só espaços → sem a parte da explicação', () => {
    for (const explanationMd of ['', '   ', '\n\t  \n']) {
      const r = examItemToCardMd({
        statementMd: 'Q',
        options: opts('a', 'b'),
        correctIds: ['o0'],
        explanationMd,
      });
      expect(r.backMd).toBe('**Resposta:** A');
    }
  });

  it('id correto inexistente nas opções é ignorado', () => {
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: opts('a', 'b', 'c'),
      correctIds: ['fantasma', 'o1'],
      explanationMd: '',
    });
    expect(r.backMd).toBe('**Resposta:** B');
  });

  it('id correto repetido não duplica a letra', () => {
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: opts('a', 'b', 'c'),
      correctIds: ['o1', 'o1'],
      explanationMd: '',
    });
    expect(r.backMd).toBe('**Resposta:** B');
  });

  it('true_false (2 opções)', () => {
    const r = examItemToCardMd({
      statementMd: 'O céu é azul?',
      options: [
        { id: 't', textMd: 'Verdadeiro' },
        { id: 'f', textMd: 'Falso' },
      ],
      correctIds: ['f'],
      explanationMd: 'Depende da hora.',
    });
    expect(r.frontMd).toBe('O céu é azul?\n\nA) Verdadeiro\nB) Falso');
    expect(r.backMd).toBe('**Resposta:** B\n\nDepende da hora.');
  });

  it('10 opções usam as letras A..J; a última correta vira J', () => {
    const texts = Array.from({ length: 10 }, (_, i) => `op${i}`);
    const r = examItemToCardMd({
      statementMd: 'Q',
      options: opts(...texts),
      correctIds: ['o9', 'o0'],
      explanationMd: '',
    });
    const lines = r.frontMd.split('\n');
    expect(lines.slice(2)).toEqual([
      'A) op0',
      'B) op1',
      'C) op2',
      'D) op3',
      'E) op4',
      'F) op5',
      'G) op6',
      'H) op7',
      'I) op8',
      'J) op9',
    ]);
    expect(r.backMd).toBe('**Resposta:** A, J');
  });

  it('enunciado e opções com markdown multilinha são preservados sem alteração', () => {
    const r = examItemToCardMd({
      statementMd: 'Linha 1\n\n```js\nx()\n```',
      options: opts('`a`', '**b**'),
      correctIds: ['o0'],
      explanationMd: 'Ver [doc](https://example.com).',
    });
    expect(r.frontMd).toBe('Linha 1\n\n```js\nx()\n```\n\nA) `a`\nB) **b**');
    expect(r.backMd).toBe('**Resposta:** A\n\nVer [doc](https://example.com).');
  });

  it('card longo: não trunca (o corte em 20000 é decisão do service)', () => {
    const statementMd = 'x'.repeat(25_000);
    const r = examItemToCardMd({
      statementMd,
      options: opts('a', 'b'),
      correctIds: ['o1'],
      explanationMd: 'y'.repeat(5_000),
    });
    expect(r.frontMd).toBe(`${statementMd}\n\nA) a\nB) b`);
    expect(r.frontMd.length).toBe(25_000 + 2 + 4 + 1 + 4);
    expect(r.backMd).toBe(`**Resposta:** B\n\n${'y'.repeat(5_000)}`);
  });

  it('não muta a entrada', () => {
    const input = {
      statementMd: 'Q',
      options: opts('a', 'b', 'c'),
      correctIds: ['o2', 'o0'],
      explanationMd: 'E',
    };
    const snapshot = JSON.parse(JSON.stringify(input)) as unknown;
    examItemToCardMd(input);
    expect(input).toEqual(snapshot);
  });
});
