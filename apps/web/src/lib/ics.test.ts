import { describe, expect, it } from 'vitest';
import type { PlanItem } from '@cortex/shared';
import { escapeIcs, foldLine, planToIcs } from './ics';

const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  id: '11111111-1111-4111-8111-111111111111',
  trackId: '22222222-2222-4222-8222-222222222222',
  date: '2030-01-31',
  kind: 'study',
  topicId: null,
  title: 'Linux: permissões, chmod; e mais',
  minutes: 90,
  doneAt: null,
  ...over,
});

describe('escapeIcs', () => {
  it('escapa vírgula, ponto e vírgula, barra e quebra de linha', () => {
    expect(escapeIcs('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });
});

describe('foldLine', () => {
  it('não mexe em linhas curtas', () => {
    expect(foldLine('SUMMARY:curto')).toBe('SUMMARY:curto');
  });
  it('quebra em 75 bytes com continuação e sem cortar caracteres multibyte', () => {
    const folded = foldLine('SUMMARY:' + 'ção📖'.repeat(30));
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    const enc = new TextEncoder();
    for (const [i, p] of parts.entries()) {
      expect(enc.encode(p).length).toBeLessThanOrEqual(75);
      if (i > 0) expect(p.startsWith(' ')).toBe(true);
    }
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe('SUMMARY:' + 'ção📖'.repeat(30));
  });
});

describe('planToIcs', () => {
  const ics = planToIcs([item(), item({ id: '33333333-3333-4333-8333-333333333333', kind: 'mock', title: 'Prova', minutes: 45, doneAt: '2030-01-31T10:00:00.000Z' })], 'Back-end', new Date('2030-01-01T12:00:00Z'));

  it('é um calendário válido com CRLF', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).not.toMatch(/[^\r]\n/);
  });
  it('eventos de dia inteiro com fim exclusivo (vira o mês corretamente)', () => {
    expect(ics).toContain('DTSTART;VALUE=DATE:20300131');
    expect(ics).toContain('DTEND;VALUE=DATE:20300201');
  });
  it('escapa o título e marca tarefa concluída', () => {
    expect(ics).toContain('Linux: permissões\\, chmod\\; e mais');
    expect(ics).toContain('Prova ✓');
  });
  it('usa o id da tarefa como UID estável', () => {
    expect(ics).toContain('UID:11111111-1111-4111-8111-111111111111@cortexo');
    expect(ics).toContain('DTSTAMP:20300101T120000Z');
  });
  it('lista vazia gera só o calendário', () => {
    expect(planToIcs([], 'x')).not.toContain('VEVENT');
  });
});
