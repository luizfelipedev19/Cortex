import { describe, expect, it } from 'vitest';
import {
  createExamSchema,
  examQuestionViewSchema,
  saveExamAnswerSchema,
  updateTrackSchema,
} from '../index.js';

const id = () => crypto.randomUUID();
const base = { examId: id(), trackId: id(), questionCount: 10, timeLimitS: null };

describe('createExamSchema', () => {
  it('aplica dryRun=false por padrão', () => {
    expect(createExamSchema.parse({ ...base, mode: 'custom' }).dryRun).toBe(false);
  });
  it('rejeita topicIds no blueprint', () => {
    const r = createExamSchema.safeParse({ ...base, mode: 'blueprint', topicIds: [id()] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('topics_not_allowed');
  });
  it('limites de contagem e tempo', () => {
    expect(createExamSchema.safeParse({ ...base, mode: 'custom', questionCount: 201 }).success).toBe(false);
    expect(createExamSchema.safeParse({ ...base, mode: 'custom', timeLimitS: 59 }).success).toBe(false);
    expect(createExamSchema.safeParse({ ...base, mode: 'custom', timeLimitS: 21_601 }).success).toBe(false);
  });
});

describe('saveExamAnswerSchema', () => {
  it('rejeita ids repetidos', () => {
    const a = id();
    const r = saveExamAnswerSchema.safeParse({ selectedOptionIds: [a, a], flagged: false });
    expect(r.error?.issues[0]?.message).toBe('invalid_selection');
  });
  it('aceita vazio', () => {
    expect(saveExamAnswerSchema.safeParse({ selectedOptionIds: [], flagged: true }).success).toBe(true);
  });
});

describe('examQuestionViewSchema', () => {
  const view = {
    position: 0,
    questionId: id(),
    type: 'single',
    statementMd: 'x',
    options: [{ id: id(), textMd: 'a' }],
    selectCount: null,
    selectedOptionIds: [],
    flagged: false,
    changed: false,
    deleted: false,
  };
  it('descarta gabarito no ramo em andamento', () => {
    const out = examQuestionViewSchema.parse({
      ...view,
      revealed: false,
      correction: { isCorrect: true, correctOptionIds: [], explanationMd: 'e' },
      isCorrect: true,
    });
    expect(JSON.stringify(out)).not.toMatch(/isCorrect|correct|explanation/i);
  });
  it('exige correction no ramo revelado', () => {
    expect(examQuestionViewSchema.safeParse({ ...view, revealed: true }).success).toBe(false);
  });
});

describe('updateTrackSchema', () => {
  it('aceita parcial e nulos', () => {
    expect(updateTrackSchema.safeParse({ examDate: null, targetScore: null }).success).toBe(true);
    expect(updateTrackSchema.safeParse({ examDate: '2027-03-01', passScore: 700 }).success).toBe(true);
  });
  it('rejeita data fora do formato e contagem fora da faixa', () => {
    expect(updateTrackSchema.safeParse({ examDate: '01/03/2027' }).success).toBe(false);
    expect(updateTrackSchema.safeParse({ examQuestionCount: 0 }).success).toBe(false);
    expect(updateTrackSchema.safeParse({ examTimeLimitS: 30 }).success).toBe(false);
  });
});
