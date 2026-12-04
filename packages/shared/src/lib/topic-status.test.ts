import { describe, expect, it } from 'vitest';
import {
  MASTERY_ACCURACY_PCT,
  MASTERY_COVERAGE_PCT,
  MASTERY_MATURE_PCT,
  MATURE_INTERVAL_DAYS,
  deriveTopicStatus,
  weakTopics,
  type TopicStatusMetrics,
} from './topic-status.js';

const metrics = (over: {
  q?: Partial<TopicStatusMetrics['questions']>;
  c?: Partial<TopicStatusMetrics['cards']>;
  studyMs?: number;
}): TopicStatusMetrics => ({
  questions: { total: 0, attempted: 0, attempts: 0, lastCorrect: 0, ...over.q },
  cards: { total: 0, reviewed: 0, mature: 0, inReview: 0, ...over.c },
  studyMs: over.studyMs ?? 0,
});

describe('constantes', () => {
  it('21 dias e 80%', () => {
    expect(MATURE_INTERVAL_DAYS).toBe(21);
    expect(MASTERY_COVERAGE_PCT).toBe(80);
    expect(MASTERY_ACCURACY_PCT).toBe(80);
    expect(MASTERY_MATURE_PCT).toBe(80);
  });
});

describe('deriveTopicStatus', () => {
  it('sem nada e tema sem conteúdo: not_started', () => {
    expect(deriveTopicStatus(metrics({}))).toBe('not_started');
  });

  it('conteúdo sem atividade: not_started', () => {
    expect(deriveTopicStatus(metrics({ q: { total: 10 }, c: { total: 5 } }))).toBe('not_started');
  });

  it('só sessões: studying', () => {
    expect(deriveTopicStatus(metrics({ studyMs: 60_000 }))).toBe('studying');
    expect(deriveTopicStatus(metrics({ studyMs: 60_000, q: { total: 10 } }))).toBe('studying');
  });

  it('tema sem conteúdo com sessões nunca vira mastered', () => {
    expect(deriveTopicStatus(metrics({ studyMs: 3_600_000 }))).toBe('studying');
  });

  it('tentativa existente: reviewing', () => {
    expect(
      deriveTopicStatus(metrics({ q: { total: 10, attempted: 1, attempts: 1, lastCorrect: 1 } })),
    ).toBe('reviewing');
  });

  it('item de card em review: reviewing', () => {
    expect(
      deriveTopicStatus(metrics({ c: { total: 4, reviewed: 1, mature: 0, inReview: 1 } })),
    ).toBe('reviewing');
  });

  it('card revisado só em aprendizado (sem review): studying, não not_started', () => {
    expect(
      deriveTopicStatus(metrics({ c: { total: 4, reviewed: 1, mature: 0, inReview: 0 } })),
    ).toBe('studying');
  });

  describe('questões: fronteira de cobertura', () => {
    const q = (attempted: number) => ({
      total: 100,
      attempted,
      attempts: attempted,
      lastCorrect: attempted,
    });
    it('79% de cobertura: reviewing', () => {
      expect(deriveTopicStatus(metrics({ q: q(79) }))).toBe('reviewing');
    });
    it('80% de cobertura: mastered', () => {
      expect(deriveTopicStatus(metrics({ q: q(80) }))).toBe('mastered');
    });
  });

  describe('questões: fronteira de acerto da última tentativa', () => {
    const q = (lastCorrect: number) => ({
      total: 100,
      attempted: 100,
      attempts: 130,
      lastCorrect,
    });
    it('79%: reviewing', () => {
      expect(deriveTopicStatus(metrics({ q: q(79) }))).toBe('reviewing');
    });
    it('80%: mastered', () => {
      expect(deriveTopicStatus(metrics({ q: q(80) }))).toBe('mastered');
    });
    it('acerto histórico alto não compensa a última tentativa', () => {
      expect(
        deriveTopicStatus(
          metrics({ q: { total: 10, attempted: 10, attempts: 100, lastCorrect: 5 } }),
        ),
      ).toBe('reviewing');
    });
  });

  describe('cards: fronteira de maduros', () => {
    const c = (mature: number) => ({ total: 100, reviewed: 100, mature, inReview: 100 });
    it('79%: reviewing', () => {
      expect(deriveTopicStatus(metrics({ c: c(79) }))).toBe('reviewing');
    });
    it('80%: mastered', () => {
      expect(deriveTopicStatus(metrics({ c: c(80) }))).toBe('mastered');
    });
  });

  it('questões e cards: os dois precisam passar', () => {
    const q = { total: 10, attempted: 10, attempts: 10, lastCorrect: 10 };
    expect(
      deriveTopicStatus(metrics({ q, c: { total: 10, reviewed: 10, mature: 7, inReview: 10 } })),
    ).toBe('reviewing');
    expect(
      deriveTopicStatus(metrics({ q, c: { total: 10, reviewed: 10, mature: 8, inReview: 10 } })),
    ).toBe('mastered');
    expect(
      deriveTopicStatus(
        metrics({
          q: { ...q, attempted: 7, lastCorrect: 7 },
          c: { total: 10, reviewed: 10, mature: 10, inReview: 10 },
        }),
      ),
    ).toBe('reviewing');
  });

  it('só cards (sem questões) e só questões (sem cards) dominam sozinhos', () => {
    expect(
      deriveTopicStatus(metrics({ c: { total: 5, reviewed: 5, mature: 4, inReview: 5 } })),
    ).toBe('mastered');
    expect(
      deriveTopicStatus(metrics({ q: { total: 5, attempted: 4, attempts: 4, lastCorrect: 4 } })),
    ).toBe('mastered');
  });

  it('sessões não impedem mastered', () => {
    expect(
      deriveTopicStatus(
        metrics({ studyMs: 60_000, q: { total: 5, attempted: 5, attempts: 5, lastCorrect: 5 } }),
      ),
    ).toBe('mastered');
  });
});

describe('weakTopics', () => {
  const row = (topicId: string, attempted: number, lastCorrect: number) => ({
    topicId,
    attempted,
    lastCorrect,
  });

  it('ordena pela menor taxa de acerto', () => {
    expect(weakTopics([row('a', 10, 9), row('b', 10, 2), row('c', 10, 5)])).toEqual(['b', 'c', 'a']);
  });

  it('respeita minAttempted (padrão 3)', () => {
    const rows = [row('a', 2, 0), row('b', 3, 3), row('c', 4, 2)];
    expect(weakTopics(rows)).toEqual(['c', 'b']);
    expect(weakTopics(rows, 2)).toEqual(['a', 'c', 'b']);
    expect(weakTopics(rows, 5)).toEqual([]);
  });

  it('empate de taxa: mais tentadas primeiro, depois topicId', () => {
    const rows = [row('z', 4, 2), row('b', 8, 4), row('a', 4, 2), row('c', 2, 1)];
    expect(weakTopics(rows, 1)).toEqual(['b', 'a', 'z', 'c']);
  });

  it('aplica o limite (padrão 10)', () => {
    const rows = Array.from({ length: 15 }, (_, i) => row(`t${String(i).padStart(2, '0')}`, 5, i % 5));
    expect(weakTopics(rows)).toHaveLength(10);
    expect(weakTopics(rows, 3, 3)).toHaveLength(3);
    expect(weakTopics(rows, 3, 0)).toEqual([]);
  });

  it('não muta a entrada e lida com lista vazia', () => {
    const rows = [row('a', 5, 5), row('b', 5, 0)];
    weakTopics(rows);
    expect(rows.map((r) => r.topicId)).toEqual(['a', 'b']);
    expect(weakTopics([])).toEqual([]);
  });

  it('ignora linhas sem tentativas mesmo com minAttempted 0', () => {
    expect(weakTopics([row('a', 0, 0), row('b', 1, 0)], 0)).toEqual(['b']);
  });
});
