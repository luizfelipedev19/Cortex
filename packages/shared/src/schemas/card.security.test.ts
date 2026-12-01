import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { createCardSchema } from './card.js';
import { paginationQuerySchema } from './common.js';

const distinct = (count: number): string =>
  Array.from({ length: count }, (_, i) => `{{c${i + 1}::a}}`).join(' ');

const messages = (r: { success: boolean; error?: z.ZodError }): string[] =>
  r.success ? [] : (r.error?.issues ?? []).map((i) => i.message);

describe('createCardSchema: limite de lacunas distintas no cloze', () => {
  it('101 números distintos → inválido com too_many_cloze_deletions', () => {
    const r = createCardSchema.safeParse({ type: 'cloze', frontMd: distinct(101) });
    expect(r.success).toBe(false);
    expect(messages(r)).toContain('too_many_cloze_deletions');
  });

  it('exatamente 100 distintos → válido', () => {
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: distinct(100) }).success).toBe(true);
  });

  it('1500 repetições do mesmo cN contam como 1 número distinto → válido', () => {
    const md = '{{c1::a}}'.repeat(1500);
    expect(md.length).toBeLessThanOrEqual(20_000);
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: md }).success).toBe(true);
  });

  it('muitas repetições de 100 números distintos continuam válidas', () => {
    const md = `${distinct(100)} ${distinct(100)}`;
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: md }).success).toBe(true);
  });

  it.each([
    '{{c0::x}}',
    '{{c1000::x}}',
    '{{c1000000000000000000000::x}}',
    '{{c0::x}} {{c1000::y}} {{c1000000000000000000000::z}}',
  ])('cloze só com lacunas fora de 1..999 (%s) → cloze_without_deletions', (frontMd: string) => {
    const r = createCardSchema.safeParse({ type: 'cloze', frontMd });
    expect(r.success).toBe(false);
    expect(messages(r)).toContain('cloze_without_deletions');
  });

  it('{{c999::x}} é válido', () => {
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: '{{c999::x}}' }).success).toBe(true);
  });

  it('o limite de lacunas não se aplica a basic/reversible', () => {
    expect(createCardSchema.safeParse({ type: 'basic', frontMd: distinct(101) }).success).toBe(true);
  });
});

describe('paginationQuerySchema: teto de page', () => {
  it('page 10000 é válido', () => {
    expect(paginationQuerySchema.parse({ page: '10000' }).page).toBe(10_000);
    expect(paginationQuerySchema.safeParse({ page: 10_000 }).success).toBe(true);
  });

  it.each(['10001', '9007199254740991', '1e300'])('page %s é inválido', (page: string) => {
    expect(paginationQuerySchema.safeParse({ page }).success).toBe(false);
  });

  it('page 1 e default continuam', () => {
    expect(paginationQuerySchema.parse({ page: '1' }).page).toBe(1);
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });
});
