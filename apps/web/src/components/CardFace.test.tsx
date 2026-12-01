import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CardFace } from './CardFace';
import Markdown from './Markdown';

const render = (props: Omit<Parameters<typeof CardFace>[0], 'Renderer'>) =>
  renderToStaticMarkup(<CardFace {...props} Renderer={Markdown} />);

describe('CardFace', () => {
  it('basic: frente e verso', () => {
    const html = render({
      type: 'basic',
      variant: 'fwd',
      frontMd: 'Pergunta',
      backMd: 'Resposta',
      showBack: true,
    });
    expect(html.indexOf('Pergunta')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('Pergunta')).toBeLessThan(html.indexOf('Resposta'));
  });

  it('basic: verso oculto antes de virar', () => {
    const html = render({
      type: 'basic',
      variant: 'fwd',
      frontMd: 'Pergunta',
      backMd: 'Resposta',
      showBack: false,
    });
    expect(html).not.toContain('Resposta');
  });

  it('reversible rev inverte os lados', () => {
    const html = render({
      type: 'reversible',
      variant: 'rev',
      frontMd: 'termo',
      backMd: 'definição',
      showBack: true,
    });
    expect(html.indexOf('definição')).toBeLessThan(html.indexOf('termo'));
  });

  it('cloze c2: frente esconde só c2; verso mostra c2 em negrito', () => {
    const base = {
      type: 'cloze' as const,
      variant: 'c2',
      frontMd: 'A {{c1::um}} e {{c2::dois}}',
      backMd: 'extra',
    };
    const front = render({ ...base, showBack: false });
    expect(front).toContain('[...]');
    expect(front).toContain('um');
    expect(front).not.toContain('dois');

    const full = render({ ...base, showBack: true });
    expect(full).toContain('<strong>dois</strong>');
    expect(full).toContain('extra');
  });
});
