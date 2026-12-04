import type { ExamEvolutionPoint, ProgressTopic } from '@cortex/shared';
import { describe, expect, it } from 'vitest';
import {
  chartPoints,
  daysToExamText,
  formatDuration,
  formatStopwatch,
  goalProgress,
  groupTopicsByDomain,
  parseLocalDateTime,
  passPctOf,
  ratioPct,
  sessionInputToBody,
  statusIcon,
  statusLabel,
  toLocalDateTimeValue,
} from './progressLogic';

const point = (over: Partial<ExamEvolutionPoint> = {}): ExamEvolutionPoint => ({
  examId: '00000000-0000-4000-8000-000000000001',
  finishedAt: '2026-01-01T00:00:00.000Z',
  mode: 'custom',
  questionCount: 10,
  pct: 0.5,
  scaled: 550,
  scaleMin: 100,
  scaleMax: 1000,
  passScore: 720,
  passed: false,
  ...over,
});

describe('chartPoints', () => {
  it('sem pontos: nada a desenhar', () => {
    const c = chartPoints([], 300, 150);
    expect(c.points).toEqual([]);
    expect(c.passY).toBeNull();
    expect(c.line).toBe('');
  });

  it('um ponto fica no centro horizontal', () => {
    const c = chartPoints([point()], 300, 150);
    expect(c.points).toHaveLength(1);
    expect(c.points[0]!.x).toBe((c.plot.left + c.plot.right) / 2);
    expect(c.points[0]!.pct).toBe(50);
  });

  it('pct 0 na base e 1 no topo; vários pontos de ponta a ponta', () => {
    const c = chartPoints([point({ pct: 0 }), point({ pct: 1 })], 300, 150);
    expect(c.points[0]!.x).toBe(c.plot.left);
    expect(c.points[1]!.x).toBe(c.plot.right);
    expect(c.points[0]!.y).toBe(c.plot.bottom);
    expect(c.points[1]!.y).toBe(c.plot.top);
  });

  it('limita pct fora de 0..1', () => {
    const c = chartPoints([point({ pct: 1.4 }), point({ pct: -0.2 })], 300, 150);
    expect(c.points.map((p) => p.pct)).toEqual([100, 0]);
  });

  it('normaliza a aprovação pela escala do último ponto', () => {
    const a = point({ scaleMin: 0, scaleMax: 100, passScore: 70 });
    const b = point({ scaleMin: 100, scaleMax: 1000, passScore: 550 });
    expect(passPctOf(a)).toBe(70);
    expect(passPctOf(b)).toBe(50);
    const c = chartPoints([a, b], 300, 150);
    expect(c.passPct).toBe(50);
    expect(c.passY).toBe(c.plot.bottom - 0.5 * (c.plot.bottom - c.plot.top));
  });

  it('escala degenerada não divide por zero', () => {
    expect(passPctOf(point({ scaleMin: 10, scaleMax: 10 }))).toBe(0);
  });

  it('área mínima não gera coordenadas inválidas', () => {
    const c = chartPoints([point(), point()], 10, 10);
    for (const p of c.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });
});

describe('formatDuration', () => {
  it('bordas', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(-5)).toBe('0 min');
    expect(formatDuration(59_999)).toBe('< 1 min');
    expect(formatDuration(60_000)).toBe('1 min');
    expect(formatDuration(45 * 60_000)).toBe('45 min');
    expect(formatDuration(65 * 60_000)).toBe('1 h 05 min');
    expect(formatDuration(120 * 60_000)).toBe('2 h 00 min');
  });
});

describe('formatStopwatch', () => {
  it('mm:ss e h:mm:ss', () => {
    expect(formatStopwatch(0)).toBe('00:00');
    expect(formatStopwatch(61_000)).toBe('01:01');
    expect(formatStopwatch(3_661_000)).toBe('1:01:01');
    expect(formatStopwatch(-1)).toBe('00:00');
  });
});

describe('daysToExamText', () => {
  it('cobre nulo, hoje, singular, plural e passado', () => {
    expect(daysToExamText(null)).toBe('Defina a data da prova');
    expect(daysToExamText(0)).toBe('A prova é hoje');
    expect(daysToExamText(1)).toBe('Prova em 1 dia');
    expect(daysToExamText(30)).toBe('Prova em 30 dias');
    expect(daysToExamText(-1)).toBe('A prova foi ontem');
    expect(daysToExamText(-10)).toBe('A prova foi há 10 dias');
  });
});

describe('status', () => {
  it('rótulos e ícones distintos', () => {
    expect(statusLabel('not_started')).toBe('Não iniciado');
    expect(statusLabel('studying')).toBe('Estudando');
    expect(statusLabel('reviewing')).toBe('Revisando');
    expect(statusLabel('mastered')).toBe('Dominado');
    const icons = (['not_started', 'studying', 'reviewing', 'mastered'] as const).map(statusIcon);
    expect(new Set(icons).size).toBe(4);
  });
});

describe('goalProgress', () => {
  it('meta 0 ou negativa → null', () => {
    expect(goalProgress(1000, 0)).toBeNull();
    expect(goalProgress(1000, -5)).toBeNull();
  });
  it('proporção, clamp em 0 e 100', () => {
    expect(goalProgress(0, 60)).toBe(0);
    expect(goalProgress(12 * 60_000, 60)).toBe(20);
    expect(goalProgress(60 * 60_000, 60)).toBe(100);
    expect(goalProgress(90 * 60_000, 60)).toBe(100);
    expect(goalProgress(-1, 60)).toBe(0);
  });
});

describe('ratioPct', () => {
  it('sem denominador → null', () => {
    expect(ratioPct(0, 0)).toBeNull();
    expect(ratioPct(1, 3)).toBe(33);
  });
});

const T = (id: string, parentId: string | null, domainId: string | null): ProgressTopic => ({
  topicId: id,
  parentId,
  domainId,
  name: id,
  status: 'not_started',
  autoStatus: 'not_started',
  statusOverride: null,
  questions: { total: 0, attempted: 0, coveragePct: 0, attempts: 0, correct: 0, lastCorrect: 0, accuracy: null },
  cards: { total: 0, reviewed: 0, mature: 0, maturePct: 0 },
  studyMs: 0,
});

describe('groupTopicsByDomain', () => {
  const domains = [
    { domainId: 'd1', name: 'D1' },
    { domainId: 'd2', name: 'D2' },
  ];

  it('agrupa por domínio efetivo, em pré-ordem, com profundidade', () => {
    const g = groupTopicsByDomain(
      [T('b', 'a', 'd1'), T('a', null, 'd1'), T('c', null, 'd2'), T('a1', 'b', 'd1')],
      domains,
    );
    expect(g.map((x) => x.name)).toEqual(['D1', 'D2']);
    expect(g[0]!.rows.map((r) => [r.topic.topicId, r.depth])).toEqual([
      ['a', 0],
      ['b', 1],
      ['a1', 2],
    ]);
  });

  it('sem domínio vai por último; omite grupos vazios', () => {
    const g = groupTopicsByDomain([T('x', null, null), T('y', null, 'd2')], domains);
    expect(g.map((x) => x.domainId)).toEqual(['d2', null]);
  });

  it('pai em outro domínio ou ausente vira raiz', () => {
    const g = groupTopicsByDomain([T('p', null, 'd1'), T('k', 'p', 'd2'), T('o', 'ghost', 'd1')], domains);
    expect(g.find((x) => x.domainId === 'd2')!.rows[0]!.depth).toBe(0);
    expect(g.find((x) => x.domainId === 'd1')!.rows.map((r) => r.depth)).toEqual([0, 0]);
  });

  it('domínio desconhecido cai em "Sem domínio"; lista vazia → []', () => {
    expect(groupTopicsByDomain([T('x', null, 'zzz')], domains)[0]!.domainId).toBeNull();
    expect(groupTopicsByDomain([], domains)).toEqual([]);
  });
});

describe('sessionInputToBody', () => {
  const now = new Date('2026-05-10T12:00:00Z');
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    trackId: 't',
    topicId: null,
    startedAt: new Date('2026-05-10T10:00:00Z'),
    durationS: 3600,
    note: '  ',
  };

  it('monta o corpo, omitindo tema e nota vazios', () => {
    const r = sessionInputToBody(base, now);
    expect(r).toEqual({
      ok: true,
      body: { id: base.id, trackId: 't', startedAt: '2026-05-10T10:00:00.000Z', durationS: 3600 },
    });
  });

  it('inclui tema e nota aparada', () => {
    const r = sessionInputToBody({ ...base, topicId: 'tp', note: ' ok ' }, now);
    expect(r).toMatchObject({ ok: true, body: { topicId: 'tp', note: 'ok' } });
  });

  it('valida trilha, início, duração mínima e máxima', () => {
    expect(sessionInputToBody({ ...base, trackId: '' }, now)).toEqual({ ok: false, error: 'no_track' });
    expect(sessionInputToBody({ ...base, startedAt: null }, now)).toEqual({ ok: false, error: 'invalid_start' });
    expect(sessionInputToBody({ ...base, startedAt: new Date('x') }, now)).toEqual({
      ok: false,
      error: 'invalid_start',
    });
    expect(sessionInputToBody({ ...base, durationS: NaN }, now)).toEqual({ ok: false, error: 'invalid_duration' });
    expect(sessionInputToBody({ ...base, durationS: 59 }, now)).toEqual({ ok: false, error: 'too_short' });
    expect(sessionInputToBody({ ...base, durationS: 60 }, now).ok).toBe(true);
    expect(sessionInputToBody({ ...base, durationS: 43_201 }, now)).toEqual({ ok: false, error: 'too_long' });
  });

  it('rejeita fim no futuro além de 60 s de tolerância', () => {
    const start = new Date(now.getTime() - 60_000);
    expect(sessionInputToBody({ ...base, startedAt: start, durationS: 121 }, now)).toEqual({
      ok: false,
      error: 'future',
    });
    expect(sessionInputToBody({ ...base, startedAt: start, durationS: 60 + 60 - 1 }, now).ok).toBe(true);
    expect(sessionInputToBody({ ...base, startedAt: new Date(now.getTime() + 3_600_000) }, now)).toEqual({
      ok: false,
      error: 'future',
    });
  });
});

describe('datetime-local', () => {
  it('ida e volta na hora local', () => {
    const d = new Date(2026, 4, 10, 9, 5);
    expect(toLocalDateTimeValue(d)).toBe('2026-05-10T09:05');
    expect(parseLocalDateTime('2026-05-10T09:05')?.getTime()).toBe(d.getTime());
  });
  it('rejeita formato inválido', () => {
    expect(parseLocalDateTime('')).toBeNull();
    expect(parseLocalDateTime('2026-13-45T99:99')).toBeNull();
  });
});
