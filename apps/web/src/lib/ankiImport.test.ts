import { describe, expect, it } from 'vitest';
import { createCardSchema } from '@cortex/shared';
import { ankiHtmlToMd, parseAnki } from './ankiImport';

describe('ankiHtmlToMd', () => {
  it('converte o HTML simples do Anki', () => {
    expect(ankiHtmlToMd('Olá<br>mundo &amp; <b>negrito</b> e <i>itálico</i>')).toBe('Olá\nmundo & **negrito** e *itálico*');
    expect(ankiHtmlToMd('<div>a</div><div>b</div>')).toBe('a\nb');
    expect(ankiHtmlToMd('x <img src="a.png"> y [sound:a.mp3]')).toBe('x  y');
  });
});

describe('parseAnki', () => {
  it('texto simples com cabeçalho, separador tab e tags', () => {
    const txt = '#separator:tab\n#html:true\n#tags column:3\nO que é S3?\tArmazenamento de <b>objetos</b>\taws s3::basico\n';
    const r = parseAnki(txt);
    expect(r.separator).toBe('tab');
    expect(r.cards).toEqual([{ type: 'basic', frontMd: 'O que é S3?', backMd: 'Armazenamento de **objetos**', tags: ['aws', 's3|basico'] }]);
  });

  it('detecta cloze e mantém o extra como verso', () => {
    const r = parseAnki('O S3 guarda {{c1::objetos}}\tExtra\n');
    expect(r.cards[0]).toMatchObject({ type: 'cloze', frontMd: 'O S3 guarda {{c1::objetos}}', backMd: 'Extra' });
  });

  it('CSV com vírgula, aspas e quebra de linha dentro do campo', () => {
    const r = parseAnki('"Pergunta, com vírgula","Linha 1\nLinha 2"\nSimples,Resposta\n');
    expect(r.separator).toBe(',');
    expect(r.cards.map((c) => [c.frontMd, c.backMd])).toEqual([['Pergunta, com vírgula', 'Linha 1\nLinha 2'], ['Simples', 'Resposta']]);
  });

  it('ponto e vírgula e aspas escapadas', () => {
    const r = parseAnki('a;"diz ""oi"""\n');
    expect(r.separator).toBe(';');
    expect(r.cards[0]!.backMd).toBe('diz "oi"');
  });

  it('descarta linhas sem verso ou vazias, e conta o que ficou de fora', () => {
    const r = parseAnki('só frente\n\nok\tresposta\n');
    expect(r.cards).toHaveLength(1);
    expect(r.skipped).toBe(1);
  });

  it('tags extras entram em todos os cards, sem duplicar', () => {
    const r = parseAnki('a\tb\tx\n', ['anki', 'x']);
    expect(r.cards[0]!.tags).toEqual(['anki', 'x']);
  });

  it('todo card produzido é aceito pela validação do servidor', () => {
    const r = parseAnki('P1\tR1\nO {{c1::x}} é\t\n');
    for (const c of r.cards) expect(createCardSchema.safeParse(c).success).toBe(true);
  });

  it('BOM e quebras CRLF', () => {
    const r = parseAnki('﻿a\tb\r\nc\td\r\n');
    expect(r.cards.map((c) => c.frontMd)).toEqual(['a', 'c']);
  });
});
