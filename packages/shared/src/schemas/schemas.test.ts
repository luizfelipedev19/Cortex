import { describe, expect, it } from 'vitest';
import { createCardSchema } from './card.js';
import { answerBodySchema } from './review.js';
import { updateSettingsSchema } from './settings.js';
import { createNoteSchema } from './note.js';

describe('createCardSchema', () => {
  it('exige lacuna em cloze', () => {
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: 'sem lacuna' }).success).toBe(false);
    expect(createCardSchema.safeParse({ type: 'cloze', frontMd: '{{c1::a}}' }).success).toBe(true);
  });
  it('reversible exige os dois lados', () => {
    expect(createCardSchema.safeParse({ type: 'reversible', frontMd: 'a', backMd: ' ' }).success).toBe(false);
    expect(createCardSchema.safeParse({ type: 'reversible', frontMd: 'a', backMd: 'b' }).success).toBe(true);
  });
  it('basic exige front', () => {
    expect(createCardSchema.safeParse({ type: 'basic', frontMd: ' ' }).success).toBe(false);
    expect(createCardSchema.safeParse({ type: 'basic', frontMd: 'q' }).success).toBe(true);
  });
  it('limita tags', () => {
    const tags = Array.from({ length: 21 }, (_, i) => `t${i}`);
    expect(createCardSchema.safeParse({ type: 'basic', frontMd: 'q', tags }).success).toBe(false);
    expect(createCardSchema.safeParse({ type: 'basic', frontMd: 'q', tags: [' '] }).success).toBe(false);
  });
});

describe('updateSettingsSchema', () => {
  it('valida fuso e limites', () => {
    expect(updateSettingsSchema.safeParse({ timezone: 'America/New_York' }).success).toBe(true);
    expect(updateSettingsSchema.safeParse({ timezone: 'Foo/Bar' }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ dailyNewLimit: -1 }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ dailyNewLimit: 10000 }).success).toBe(false);
    expect(updateSettingsSchema.safeParse({ dailyReviewLimit: 99999 }).success).toBe(true);
  });
});

describe('answerBodySchema', () => {
  it('aceita só 1/3/4/5', () => {
    expect(answerBodySchema.safeParse({ rating: 3, responseMs: 0 }).success).toBe(true);
    expect(answerBodySchema.safeParse({ rating: 2, responseMs: 0 }).success).toBe(false);
    expect(answerBodySchema.safeParse({ rating: 3, responseMs: 3_600_001 }).success).toBe(false);
  });
});

describe('createNoteSchema', () => {
  it('aplica defaults', () => {
    const r = createNoteSchema.parse({ title: ' t ', bodyMd: '' });
    expect(r).toMatchObject({ title: 't', topicIds: [], tags: [] });
  });
});
