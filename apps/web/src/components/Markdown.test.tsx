import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Markdown from './Markdown';

const render = (source: string) => renderToStaticMarkup(<Markdown source={source} />);

describe('Markdown', () => {
  it('não gera tag script', () => {
    const html = render('<script>alert(1)</script>');
    expect(html).not.toMatch(/<script/i);
  });

  it('remove onerror de img', () => {
    const html = render('<img src=x onerror=alert(1)>');
    expect(html).not.toMatch(/onerror/i);
  });

  it('bloqueia href javascript:', () => {
    const html = render('[x](javascript:alert(1))');
    expect(html).not.toMatch(/href="javascript:/i);
  });

  it('realça blocos de código com classe hljs', () => {
    const html = render('```ts\nconst a: number = 1;\n```');
    expect(html).toMatch(/class="[^"]*hljs/);
  });

  it('links externos abrem em nova aba com noopener', () => {
    const html = render('[x](https://example.com)');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
