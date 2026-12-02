import { describe, expect, it } from 'vitest';
import { QUESTION_CSV_HEADER, csvRecordToItem, itemToCsvCells, validateCsvHeader } from './question-transfer.js';

type Item = Parameters<typeof itemToCsvCells>[0];

const EXPECTED_HEADER = [
  'type',
  'statement_md',
  'option1',
  'option2',
  'option3',
  'option4',
  'option5',
  'option6',
  'option7',
  'option8',
  'option9',
  'option10',
  'correct',
  'answer_md',
  'explanation_md',
  'difficulty',
  'weight',
  'topic_id',
  'topic',
  'source',
  'year',
  'tags',
];

const HEADER: string[] = [...QUESTION_CSV_HEADER];

/** Monta uma linha na ordem do header; colunas omitidas ficam vazias. */
function row(fields: Record<string, string>, header: string[] = HEADER): string[] {
  return header.map((col) => fields[col] ?? '');
}

const BASE = { difficulty: 'medium', weight: '1' };

function toItem(header: string[], cells: string[]): Item {
  const r = csvRecordToItem(header, cells) as { item?: Item; errors?: unknown };
  if (!r.item) throw new Error(`esperava item, veio ${JSON.stringify(r)}`);
  return r.item;
}

/** Códigos de erro, tolerante ao formato exato ({code} | string). */
function errorCodes(r: unknown): string[] {
  const errors = (r as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return [];
  return errors.map((e: unknown) => (typeof e === 'string' ? e : String((e as { code?: unknown }).code)));
}

function expectErrors(header: string[], cells: string[]): string[] {
  const r = csvRecordToItem(header, cells);
  expect((r as { item?: unknown }).item).toBeUndefined();
  const codes = errorCodes(r);
  expect(codes.length).toBeGreaterThan(0);
  return codes;
}

/** Normaliza o retorno de validateCsvHeader para lista de códigos (vazia = ok). */
function headerCodes(r: unknown): string[] {
  if (r === null || r === undefined || r === true) return [];
  if (typeof r === 'string') return [r];
  if (Array.isArray(r)) return r.flatMap(headerCodes);
  if (typeof r === 'object') {
    const o = r as { ok?: unknown; code?: unknown; error?: unknown; errors?: unknown };
    if (o.ok === true) return [];
    if (typeof o.code === 'string') return [o.code];
    if (typeof o.error === 'string') return [o.error];
    if (o.errors !== undefined) return headerCodes(o.errors);
  }
  return [JSON.stringify(r)];
}

describe('QUESTION_CSV_HEADER (ADR 0003 §CSV v1)', () => {
  it('ordem exata das colunas', () => {
    expect(HEADER).toEqual(EXPECTED_HEADER);
  });
});

describe('validateCsvHeader', () => {
  it('header canônico é aceito', () => {
    expect(headerCodes(validateCsvHeader(HEADER))).toEqual([]);
  });

  it('colunas em qualquer ordem são aceitas', () => {
    expect(headerCodes(validateCsvHeader([...HEADER].reverse()))).toEqual([]);
  });

  it('coluna desconhecida → unknown_column', () => {
    expect(headerCodes(validateCsvHeader([...HEADER, 'extra']))).toContain('unknown_column');
  });

  it('coluna faltando → missing_column', () => {
    expect(headerCodes(validateCsvHeader(HEADER.filter((c) => c !== 'correct')))).toContain('missing_column');
    expect(headerCodes(validateCsvHeader(HEADER.filter((c) => c !== 'option10')))).toContain('missing_column');
  });
});

describe('csvRecordToItem: tipos e gabarito', () => {
  it('single com correct "2" → só a opção 2 correta', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q?', option1: 'A', option2: 'B', option3: 'C', correct: '2' }));
    expect(item.type).toBe('single');
    expect(item.options.map((o) => [o.textMd, o.isCorrect])).toEqual([
      ['A', false],
      ['B', true],
      ['C', false],
    ]);
  });

  it('multiple com correct "1;3"', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'multiple', statement_md: 'Q?', option1: 'A', option2: 'B', option3: 'C', correct: '1;3' }));
    expect(item.options.map((o) => o.isCorrect)).toEqual([true, false, true]);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['Falso', false],
    ['VERDADEIRO', true],
    ['verdadeiro', true],
    ['FALSE', false],
  ] as const)('true_false com correct %j → correctAnswer %s', (correct: string, expected: boolean) => {
    const item = toItem(HEADER, row({ ...BASE, type: 'true_false', statement_md: 'Q?', correct }));
    expect(item.type).toBe('true_false');
    expect(item.correctAnswer).toBe(expected);
  });

  it('essay com correct vazio e answer_md', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Explique.', answer_md: 'Gabarito' }));
    expect(item.type).toBe('essay');
    expect(item.answerMd).toBe('Gabarito');
    expect(item.options).toEqual([]);
  });

  it('colunas em outra ordem produzem o mesmo item', () => {
    const fields = { ...BASE, type: 'single', statement_md: 'Q?', option1: 'A', option2: 'B', correct: '1', tags: 'x;y' };
    const shuffled = [...HEADER].reverse();
    expect(toItem(shuffled, row(fields, shuffled))).toEqual(toItem(HEADER, row(fields)));
  });

  it('tags "a;b" → ["a","b"]', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Q', answer_md: 'R', tags: 'a;b' }));
    expect(item.tags).toEqual(['a', 'b']);
  });

  it('tags vazias → []', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Q', answer_md: 'R' }));
    expect(item.tags).toEqual([]);
  });

  it('numéricos são convertidos (weight, year)', () => {
    const item = toItem(HEADER, row({ type: 'essay', statement_md: 'Q', answer_md: 'R', difficulty: 'hard', weight: '7', year: '2024' }));
    expect(item.weight).toBe(7);
    expect(item.year).toBe(2024);
    expect(item.difficulty).toBe('hard');
  });

  it('unescapeFormula aplicado nas células ("\'=x" → "=x", "\'- item" → "- item")', () => {
    const item = toItem(HEADER, row({ ...BASE, type: 'single', statement_md: "'=x", option1: "'- item", option2: 'B', correct: '1' }));
    expect(item.statementMd).toBe('=x');
    expect(item.options[0]?.textMd).toBe('- item');
  });
});

describe('csvRecordToItem: erros', () => {
  it('buraco nas opções (option1 e option3 sem option2) → options_gap', () => {
    const codes = expectErrors(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q', option1: 'A', option3: 'C', correct: '1' }));
    expect(codes).toContain('options_gap');
  });

  it('opções começando depois de option1 → options_gap', () => {
    const codes = expectErrors(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q', option2: 'B', option3: 'C', correct: '1' }));
    expect(codes).toContain('options_gap');
  });

  it.each(['3', '0', '-1', 'abc', '1;9'])('correct %j fora de 1..n → erro', (correct: string) => {
    expectErrors(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q', option1: 'A', option2: 'B', correct }));
  });

  it('true_false com correct inválido → erro', () => {
    expectErrors(HEADER, row({ ...BASE, type: 'true_false', statement_md: 'Q', correct: 'talvez' }));
    expectErrors(HEADER, row({ ...BASE, type: 'true_false', statement_md: 'Q', correct: '' }));
  });

  it('regras de corretas do tipo valem (single com 2 corretas, multiple com 1)', () => {
    expectErrors(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q', option1: 'A', option2: 'B', correct: '1;2' }));
    expectErrors(HEADER, row({ ...BASE, type: 'multiple', statement_md: 'Q', option1: 'A', option2: 'B', option3: 'C', correct: '1' }));
  });

  it('tipo desconhecido → erro', () => {
    expectErrors(HEADER, row({ ...BASE, type: 'cloze', statement_md: 'Q', option1: 'A', option2: 'B', correct: '1' }));
  });

  it.each([
    ['weight', 'abc'],
    ['weight', '1.5'],
    ['year', '20x4'],
    ['year', '1800'],
    ['weight', '101'],
  ])('%s = %j → erro', (col: string, value: string) => {
    expectErrors(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Q', answer_md: 'R', [col]: value }));
  });

  it('células longas demais → erro de validação do schema', () => {
    expectErrors(HEADER, row({ ...BASE, type: 'essay', statement_md: 'x'.repeat(20_001), answer_md: 'R' }));
    expectErrors(HEADER, row({ ...BASE, type: 'single', statement_md: 'Q', option1: 'a'.repeat(4001), option2: 'B', correct: '2' }));
    expectErrors(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Q', answer_md: 'R', source: 's'.repeat(201) }));
  });

  it('essay sem answer_md → erro', () => {
    expectErrors(HEADER, row({ ...BASE, type: 'essay', statement_md: 'Q' }));
  });
});

describe('itemToCsvCells e ida e volta (sem ids)', () => {
  const common = {
    explanationMd: 'Porque, "sim".\n- motivo',
    difficulty: 'hard',
    weight: 3,
    topicId: null,
    topic: 'Pai > Filho',
    source: 'Banca, 2024',
    year: 2024,
    tags: ['a', 'b-c'],
  } as const;

  const single: Item = {
    ...common,
    tags: [...common.tags],
    type: 'single',
    statementMd: '=SOMA(A1)\nlinha 2, com "aspas"',
    options: [
      { textMd: '- item', isCorrect: false },
      { textMd: 'B, "b"', isCorrect: true },
      { textMd: '@x\r\ny', isCorrect: false },
    ],
    correctAnswer: null,
    answerMd: null,
  };

  const multiple: Item = {
    ...common,
    tags: [],
    type: 'multiple',
    statementMd: '-começa com hífen',
    options: [
      { textMd: 'A', isCorrect: true },
      { textMd: '+B', isCorrect: false },
      { textMd: 'C', isCorrect: true },
      { textMd: 'D', isCorrect: false },
    ],
    correctAnswer: null,
    answerMd: null,
    source: null,
    year: null,
    topic: null,
  };

  const essay: Item = {
    ...common,
    tags: ['x'],
    type: 'essay',
    statementMd: 'Explique:\n1. a, b\n2. "c"',
    options: [],
    correctAnswer: null,
    answerMd: '=resposta\nmodelo',
    explanationMd: '',
  };

  const trueFalse: Item = {
    ...common,
    tags: [...common.tags],
    type: 'true_false',
    statementMd: "'=já tem aspa",
    options: [],
    correctAnswer: false,
    answerMd: null,
  };

  it('itemToCsvCells segue a ordem do header', () => {
    const c = itemToCsvCells(single);
    expect(c).toHaveLength(HEADER.length);
    const at = (col: string): string | undefined => c[HEADER.indexOf(col)];
    expect(at('type')).toBe('single');
    expect(at('correct')).toBe('2');
    expect(at('weight')).toBe('3');
    expect(at('year')).toBe('2024');
    expect(at('difficulty')).toBe('hard');
    expect(at('option4')).toBe('');
    expect(at('option10')).toBe('');
    expect(at('tags')).toBe('a;b-c');
    // célula perigosa sai escapada
    expect(at('statement_md')?.startsWith("'=")).toBe(true);
    expect(at('option1')).toBe("'- item");
  });

  it('multiple exporta correct com índices 1-based separados por ";"', () => {
    const c = itemToCsvCells(multiple);
    expect(c[HEADER.indexOf('correct')]).toBe('1;3');
  });

  it.each([
    ['single', single],
    ['multiple', multiple],
    ['essay', essay],
  ] as const)('%s: item → cells → item é igual', (_l: string, item: Item) => {
    expect(toItem(HEADER, itemToCsvCells(item))).toEqual(item);
  });

  // Suposição: o formato canônico de true_false no item de transferência pode trazer `options`
  // vazio ou as 2 linhas fixas; só exigimos que todo o resto volte igual e que seja ponto fixo.
  it('true_false: item → cells → item preserva tudo (exceto a forma de options)', () => {
    const back = toItem(HEADER, itemToCsvCells(trueFalse));
    const semOptions = <T extends { options?: unknown }>(item: T) => ({ ...item, options: null });
    expect(semOptions(back)).toEqual(semOptions(trueFalse));
    expect(toItem(HEADER, itemToCsvCells(back))).toEqual(back);
  });

  it('true_false com correctAnswer true volta true', () => {
    const back = toItem(HEADER, itemToCsvCells({ ...trueFalse, correctAnswer: true }));
    expect(back.correctAnswer).toBe(true);
  });

  it('ida e volta com 10 opções', () => {
    const ten: Item = {
      ...multiple,
      options: Array.from({ length: 10 }, (_, i) => ({ textMd: `op ${i + 1}`, isCorrect: i % 3 === 0 })),
    };
    expect(toItem(HEADER, itemToCsvCells(ten))).toEqual(ten);
  });
});
