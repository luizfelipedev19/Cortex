import { validateScale } from '@cortex/shared';
import { describe, expect, it } from 'vitest';
import {
  canSelect,
  cardsResultText,
  clockView,
  diffExamConfig,
  displayElapsed,
  displayRemaining,
  finishConfirmText,
  formatClock,
  keyToAction,
  navSummary,
  nextUnanswered,
  planWarningText,
  skippedCounts,
  toTimeLimitS,
} from './examLogic';

describe('displayRemaining', () => {
  const clock = { elapsedMs: 10_000, remainingMs: 60_000 };
  it('desconta o tempo local desde o recebimento, ignorando serverNow/relógio local', () => {
    // O relógio local está "no ano 3000"; só now − receivedAt importa.
    const receivedAt = 32_503_680_000_000;
    expect(displayRemaining(clock, receivedAt, receivedAt + 5_000)).toBe(55_000);
  });
  it('não passa de zero', () => {
    expect(displayRemaining(clock, 0, 120_000)).toBe(0);
  });
  it('sem limite devolve null', () => {
    expect(displayRemaining({ elapsedMs: 5, remainingMs: null }, 0, 1000)).toBeNull();
  });
  it('limite já zerado fica em 0', () => {
    expect(displayRemaining({ elapsedMs: 0, remainingMs: 0 }, 0, 500)).toBe(0);
  });
  it('relógio local que anda para trás não aumenta o restante', () => {
    expect(displayRemaining(clock, 1000, 0)).toBe(60_000);
  });
  it('em pausa fica congelado', () => {
    expect(displayRemaining(clock, 0, 99_000, false)).toBe(60_000);
  });
  it('tempo decorrido (sem limite) cresce com o relógio', () => {
    expect(displayElapsed({ elapsedMs: 10_000, remainingMs: null }, 100, 2_100)).toBe(12_000);
    expect(displayElapsed({ elapsedMs: 10_000, remainingMs: null }, 100, 2_100, false)).toBe(10_000);
  });
});

describe('formatClock', () => {
  it('formata mm:ss e h:mm:ss', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(61_000)).toBe('01:01');
    expect(formatClock(3_600_000)).toBe('1:00:00');
    expect(formatClock(5_400_000 + 1)).toBe('1:30:01');
  });
  it('arredonda para cima e ignora negativos', () => {
    expect(formatClock(1)).toBe('00:01');
    expect(formatClock(-5)).toBe('00:00');
  });
});

const item = (answered: boolean, flagged = false, changed = false, deleted = false) => ({
  answered,
  flagged,
  changed,
  deleted,
});

describe('navSummary / nextUnanswered', () => {
  const items = [item(true), item(false, true), item(true, true, true), item(false, false, false, true)];
  it('conta respondidas, marcadas, vazias e alteradas', () => {
    expect(navSummary(items)).toEqual({ total: 4, answered: 2, flagged: 2, empty: 2, changed: 2 });
    expect(navSummary([])).toEqual({ total: 0, answered: 0, flagged: 0, empty: 0, changed: 0 });
  });
  it('acha a próxima sem resposta, circular', () => {
    expect(nextUnanswered(items, 0)).toBe(1);
    expect(nextUnanswered(items, 1)).toBe(3);
    expect(nextUnanswered(items, 3)).toBe(1);
  });
  it('null quando tudo está respondido', () => {
    expect(nextUnanswered([item(true), item(true)], 0)).toBeNull();
    expect(nextUnanswered([], 0)).toBeNull();
  });
  it('com só a atual vazia, não há outra em branco', () => {
    expect(nextUnanswered([item(false)], 0)).toBeNull();
    expect(nextUnanswered([item(false), item(true)], 0)).toBeNull();
    expect(nextUnanswered([item(false), item(false)], 1)).toBe(0);
  });
});

describe('keyToAction', () => {
  const ctx = { optionCount: 4, targetIsText: false, blocked: false };
  it('setas navegam, M marca, dígitos selecionam na ordem exibida', () => {
    expect(keyToAction('ArrowLeft', ctx)).toEqual({ kind: 'prev' });
    expect(keyToAction('ArrowRight', ctx)).toEqual({ kind: 'next' });
    expect(keyToAction('m', ctx)).toEqual({ kind: 'flag' });
    expect(keyToAction('M', ctx)).toEqual({ kind: 'flag' });
    expect(keyToAction('1', ctx)).toEqual({ kind: 'select', index: 0 });
    expect(keyToAction('4', ctx)).toEqual({ kind: 'select', index: 3 });
  });
  it('dígito além das opções e teclas desconhecidas não fazem nada', () => {
    expect(keyToAction('5', ctx)).toBeNull();
    expect(keyToAction('0', ctx)).toBeNull();
    expect(keyToAction('x', ctx)).toBeNull();
  });
  it('ignora em campo de texto, bloqueado (finalizando) e com modificador', () => {
    expect(keyToAction('ArrowRight', { ...ctx, targetIsText: true })).toBeNull();
    expect(keyToAction('1', { ...ctx, blocked: true })).toBeNull();
    expect(keyToAction('m', { ...ctx, modifier: true })).toBeNull();
  });
});

describe('canSelect', () => {
  it('multiple respeita o teto, mas desmarcar sempre vale', () => {
    expect(canSelect('multiple', ['a', 'b'], 2, 'c')).toBe(false);
    expect(canSelect('multiple', ['a', 'b'], 2, 'a')).toBe(true);
    expect(canSelect('multiple', ['a'], 2, 'c')).toBe(true);
    expect(canSelect('multiple', ['a', 'b', 'c'], null, 'd')).toBe(true);
  });
  it('single e true_false sempre aceitam (radio substitui)', () => {
    expect(canSelect('single', ['a'], null, 'b')).toBe(true);
    expect(canSelect('true_false', [], null, 'x')).toBe(true);
  });
});

describe('toTimeLimitS', () => {
  it('vazio é sem limite', () => {
    expect(toTimeLimitS('')).toBeNull();
    expect(toTimeLimitS('  ')).toBeNull();
  });
  it('converte minutos para segundos nas fronteiras 1..360', () => {
    expect(toTimeLimitS('1')).toBe(60);
    expect(toTimeLimitS('90')).toBe(5400);
    expect(toTimeLimitS('360')).toBe(21_600);
  });
  it('rejeita zero, acima de 360, decimais e lixo', () => {
    expect(toTimeLimitS('0')).toBe('invalid');
    expect(toTimeLimitS('361')).toBe('invalid');
    expect(toTimeLimitS('1.5')).toBe('invalid');
    expect(toTimeLimitS('-3')).toBe('invalid');
    expect(toTimeLimitS('abc')).toBe('invalid');
  });
});

describe('planWarningText', () => {
  it('traduz cada código', () => {
    expect(planWarningText({ code: 'domain_shortfall', requested: 20, available: 18 }, 'Redes')).toContain(
      'Redes',
    );
    expect(planWarningText({ code: 'total_shortfall', requested: 65, available: 40 })).toContain('40 de 65');
    expect(planWarningText({ code: 'weights_not_100' })).toContain('100%');
    expect(planWarningText({ code: 'excluded_without_domain', count: 7 })).toContain('7');
  });
});

describe('finishConfirmText', () => {
  it('informa não respondidas e marcadas, com plural correto', () => {
    expect(finishConfirmText({ empty: 3, flagged: 1 })).toContain(
      'Faltam 3 questões sem resposta e 1 está marcada para revisar',
    );
    expect(finishConfirmText({ empty: 1, flagged: 2 })).toContain('Faltam 1 questão sem resposta e 2 estão marcadas');
    expect(finishConfirmText({ empty: 0, flagged: 0 })).toContain('Todas as questões foram respondidas.');
  });
});

describe('validateScale', () => {
  const ok = { min: 100, pass: 720, max: 1000, target: 800 };
  it('aceita escala válida e meta nula', () => {
    expect(validateScale(ok)).toBeNull();
    expect(validateScale({ ...ok, target: null })).toBeNull();
    expect(validateScale({ min: 0, pass: 1, max: 1, target: 1 })).toBeNull();
  });
  it('invalid_scale: min ≥ pass, pass > max, max > 100000, min < 0', () => {
    expect(validateScale({ ...ok, min: 720 })).toBe('invalid_scale');
    expect(validateScale({ ...ok, pass: 1001 })).toBe('invalid_scale');
    expect(validateScale({ ...ok, max: 100_001 })).toBe('invalid_scale');
    expect(validateScale({ ...ok, min: -1 })).toBe('invalid_scale');
  });
  it('invalid_target_score fora de [min, max]', () => {
    expect(validateScale({ ...ok, target: 99 })).toBe('invalid_target_score');
    expect(validateScale({ ...ok, target: 1001 })).toBe('invalid_target_score');
  });
});

describe('clockView', () => {
  it('com limite: restante, baixo nos últimos 5 min e expirado em 0', () => {
    expect(clockView({ elapsedMs: 0, remainingMs: 600_000 }, 0, 1000, true)).toMatchObject({
      limited: true,
      text: '09:59',
      low: false,
      expired: false,
    });
    expect(clockView({ elapsedMs: 0, remainingMs: 300_000 }, 0, 0, true).low).toBe(true);
    expect(clockView({ elapsedMs: 0, remainingMs: 1000 }, 0, 2000, true).expired).toBe(true);
  });
  it('em pausa não expira e fica congelado; sem limite mostra o decorrido', () => {
    expect(clockView({ elapsedMs: 0, remainingMs: 0 }, 0, 5000, false).expired).toBe(false);
    expect(clockView({ elapsedMs: 61_000, remainingMs: null }, 0, 1000, true)).toMatchObject({
      limited: false,
      text: '01:02',
      expired: false,
    });
  });
});

describe('diffExamConfig', () => {
  const cur = {
    examDate: null,
    targetScore: 800,
    scoreMin: 100,
    passScore: 720,
    scoreMax: 1000,
    examQuestionCount: 65,
    examTimeLimitS: null,
  };
  it('devolve só o que mudou', () => {
    expect(diffExamConfig(cur, { ...cur })).toEqual({});
    expect(diffExamConfig(cur, { ...cur, targetScore: null, examTimeLimitS: 5400 })).toEqual({
      targetScore: null,
      examTimeLimitS: 5400,
    });
  });
});

describe('cardsResultText / skippedCounts', () => {
  it('separa já existentes de longos demais', () => {
    const r = {
      created: 2,
      cardIds: [],
      skipped: [
        { position: 1, reason: 'already_created' as const },
        { position: 2, reason: 'too_long' as const },
        { position: 3, reason: 'too_long' as const },
      ],
    };
    expect(skippedCounts(r.skipped)).toEqual({ alreadyCreated: 1, tooLong: 2 });
    expect(cardsResultText(r)).toBe(
      '2 cards criados, 1 já existiam, 2 itens longos demais não geram card.',
    );
    expect(cardsResultText({ created: 1, cardIds: [], skipped: [] })).toBe('1 card criado.');
  });
});
