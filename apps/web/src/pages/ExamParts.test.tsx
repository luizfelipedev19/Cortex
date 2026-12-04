import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Markdown from '../components/Markdown';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { ExamTimer, NavGrid, navCellLabel } from './ExamParts';

const MEMO = Symbol.for('react.memo');
const isMemo = (c: unknown) => (c as { $$typeof?: symbol }).$$typeof === MEMO;

const items = [
  { position: 0, answered: true, flagged: false, changed: false, deleted: false },
  { position: 1, answered: false, flagged: true, changed: true, deleted: false },
];

describe('isolamento do cronômetro', () => {
  // O tick (setNow) vive em ExamTimer; NavGrid e Markdown são memo, então um tick não os re-renderiza
  // (props idênticas por referência). A página não tem estado de tempo.
  it('NavGrid e Markdown são memoizados', () => {
    expect(isMemo(NavGrid)).toBe(true);
    expect(isMemo(Markdown)).toBe(true);
    expect(isMemo(LazyMarkdown)).toBe(true);
  });

  it('ExamTimer renderiza restante, alerta de pouco tempo e pausa', () => {
    const onExpire = vi.fn();
    const html = renderToStaticMarkup(
      <ExamTimer
        clock={{ elapsedMs: 0, remainingMs: 120_000 } as never}
        receivedAt={Date.now()}
        running
        paused={false}
        onExpire={onExpire}
      />,
    );
    expect(html).toContain('Restante');
    expect(html).toContain('exam-time low');
    const paused = renderToStaticMarkup(
      <ExamTimer
        clock={{ elapsedMs: 5000, remainingMs: null } as never}
        receivedAt={0}
        running={false}
        paused
        onExpire={onExpire}
      />,
    );
    expect(paused).toContain('Pausado');
    expect(paused).toContain('Decorrido');
  });
});

describe('NavGrid', () => {
  it('marca a atual, desabilita todos com disabled e rotula as células', () => {
    const html = renderToStaticMarkup(<NavGrid items={items} position={1} disabled onGo={() => undefined} />);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html).toContain('Questão 2: em branco, marcada para revisar, editada durante o simulado');
    expect(navCellLabel(items[0]!)).toBe('Questão 1: respondida');
  });
});
