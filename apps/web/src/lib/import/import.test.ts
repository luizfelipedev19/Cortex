import { describe, expect, it } from 'vitest';
import { pdfToMarkdown } from './pdfToMarkdown';
import type { PdfItem } from './pdfToMarkdown';
import { splitChapters } from './splitChapters';

describe('splitChapters', () => {
  it('um capítulo por # e tira o título do corpo', () => {
    const md = '# Docker\ntexto\n\n## Imagens\nmais\n\n# SQL\nselect';
    expect(splitChapters(md, 'arq')).toEqual([
      { title: 'Docker', bodyMd: 'texto\n\n## Imagens\nmais' },
      { title: 'SQL', bodyMd: 'select' },
    ]);
  });

  it('texto antes do primeiro # vira capítulo com o título de fallback', () => {
    const out = splitChapters('intro\n\n# A\nx', 'Meu arquivo');
    expect(out.map((c) => c.title)).toEqual(['Meu arquivo', 'A']);
  });

  it('sem títulos: um único capítulo', () => {
    expect(splitChapters('só texto', 'Notas')).toEqual([{ title: 'Notas', bodyMd: 'só texto' }]);
  });

  it('ignora # dentro de bloco de código e ## não divide', () => {
    const md = '# A\n```sh\n# comentário\n```\n## sub\n~~~\n# outro\n~~~';
    const out = splitChapters(md, 'f');
    expect(out).toHaveLength(1);
    expect(out[0]!.bodyMd).toContain('# comentário');
    expect(out[0]!.bodyMd).toContain('## sub');
  });

  it('limpa marcação do título e aceita CRLF', () => {
    const out = splitChapters('# **Go** e [Rust](http://x) #\r\ncorpo', 'f');
    expect(out).toEqual([{ title: 'Go e Rust', bodyMd: 'corpo' }]);
  });

  it('documento vazio devolve um capítulo vazio com o fallback', () => {
    expect(splitChapters('   \n', 'Vazio')).toEqual([{ title: 'Vazio', bodyMd: '' }]);
  });
});

const item = (str: string, y: number, h = 12, x = 50): PdfItem => ({ str, x, y, w: str.length * 6, h });

describe('pdfToMarkdown', () => {
  it('detecta títulos pelo tamanho da fonte e junta linhas do parágrafo', () => {
    const md = pdfToMarkdown([
      [
        item('Docker', 700, 24),
        item('Containers isolam', 660),
        item('processos no host.', 646),
        item('Imagens', 600, 18),
        item('Uma imagem é um modelo.', 570),
      ],
    ]);
    expect(md).toBe(
      '# Docker\n\nContainers isolam processos no host.\n\n## Imagens\n\nUma imagem é um modelo.',
    );
  });

  it('separa parágrafos por espaçamento grande', () => {
    const md = pdfToMarkdown([[item('Primeiro.', 700), item('Segundo.', 650)]]);
    expect(md).toBe('Primeiro.\n\nSegundo.');
  });

  it('converte marcadores em lista, com continuação de item', () => {
    const md = pdfToMarkdown([
      [item('• um item', 700), item('que continua', 686), item('• outro', 672)],
    ]);
    expect(md).toBe('- um item que continua\n- outro');
  });

  it('remove cabeçalho/rodapé repetidos e números de página', () => {
    const pages = [1, 2, 3, 4].map((n) => [
      item('Apostila de Estudos', 800),
      item(`Conteúdo da página ${n === 1 ? 'a' : 'b'} com bastante texto corrido aqui`, 600),
      item(String(n), 20),
    ]);
    const md = pdfToMarkdown(pages);
    expect(md).not.toContain('Apostila');
    expect(md).not.toMatch(/(^|\n)\d\n?$/);
    expect(md).toContain('Conteúdo da página');
  });

  it('junta palavra hifenizada na quebra de linha', () => {
    expect(pdfToMarkdown([[item('configura-', 700), item('ção do servidor', 686)]])).toBe(
      'configuração do servidor',
    );
  });

  it('PDF sem texto devolve string vazia', () => {
    expect(pdfToMarkdown([[], []])).toBe('');
  });
});
