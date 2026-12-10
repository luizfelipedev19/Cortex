import { describe, expect, it } from 'vitest';
import { STYLES, composeExplanation, difficultyGuide, dropRepeats, pickStyles, shuffled, similarity } from '../src/modules/ai/question-quality.js';

describe('pickStyles', () => {
  it('estilos diferentes dentro do lote (até esgotar a lista)', () => {
    const s = pickStyles(STYLES.length, () => 0.3);
    expect(new Set(s).size).toBe(STYLES.length);
    expect(pickStyles(3, () => 0)).toHaveLength(3);
  });
});

describe('similarity e dropRepeats', () => {
  it('reconhece paráfrase e distingue assuntos diferentes', () => {
    expect(similarity('Qual comando lista os arquivos de um diretório no Linux?', 'Qual comando é usado para listar arquivos de um diretório no Linux?')).toBeGreaterThan(0.5);
    expect(similarity('Como alterar o dono de um arquivo com chown?', 'O que o comando grep faz com expressões regulares?')).toBeLessThan(0.2);
    expect(similarity('', 'x')).toBe(0);
  });

  it('descarta o que repete algo existente e o que repete dentro do próprio lote', () => {
    const items = [
      { statementMd: 'Qual comando lista os arquivos de um diretório no Linux?' },
      { statementMd: 'Que comando serve para listar arquivos de um diretório do Linux?' },
      { statementMd: 'Um processo travou e não responde ao SIGTERM. Qual sinal força o encerramento?' },
      { statementMd: 'Um serviço não sobe após reiniciar: onde procurar o erro nos logs do systemd?' },
    ];
    const { kept, repeated } = dropRepeats(items, ['Para que serve o comando kill no Linux?']);
    expect(kept.map((k) => k.statementMd)).toEqual([items[0]!.statementMd, items[2]!.statementMd, items[3]!.statementMd]);
    expect(repeated).toBe(1);
    // repete uma já existente
    expect(dropRepeats([items[0]!], ['Qual comando é usado para listar arquivos de um diretório no Linux?']).kept).toHaveLength(0);
  });
});

describe('shuffled', () => {
  it('mantém os mesmos itens e não altera o original', () => {
    const a = [1, 2, 3, 4];
    const s = shuffled(a, () => 0.5);
    expect([...s].sort()).toEqual([1, 2, 3, 4]);
    expect(a).toEqual([1, 2, 3, 4]);
  });
});

describe('composeExplanation', () => {
  it('junta o conceito e o porquê de cada alternativa errada, pelo texto', () => {
    const md = composeExplanation('S3 guarda objetos.', [
      { textMd: 'S3', isCorrect: true, why: 'é objeto' },
      { textMd: 'EBS', isCorrect: false, why: 'é bloco, anexado a uma instância' },
      { textMd: 'RDS', isCorrect: false },
    ]);
    expect(md).toContain('S3 guarda objetos.');
    expect(md).toContain('**EBS:** é bloco');
    expect(md).not.toContain('**S3:** é objeto');
    expect(md).not.toContain('RDS');
  });
  it('sem porquês devolve só o conceito', () => {
    expect(composeExplanation(' só isto ', [{ textMd: 'a', isCorrect: true }])).toBe('só isto');
  });
});

describe('difficultyGuide', () => {
  it('descreve cada nível e o misto', () => {
    expect(difficultyGuide('hard')).toMatch(/DIFÍCIL/);
    expect(difficultyGuide('mixed')).toMatch(/FÁCIL[\s\S]*MÉDIA[\s\S]*DIFÍCIL/);
  });
});
