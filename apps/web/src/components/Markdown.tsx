import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import './markdown.css';

// Ordem importa: o realce roda depois da sanitização para preservar as classes hljs-*.
// Sem rehype-raw: HTML cru no texto vira texto, nunca elemento.
const remarkPlugins = [remarkGfm];
const rehypePlugins = [[rehypeSanitize, defaultSchema], rehypeHighlight] as never;

const components: Components = {
  a({ href, children }) {
    const external = href !== undefined && /^https?:\/\//i.test(href);
    return (
      <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {children}
      </a>
    );
  },
};

export default memo(function Markdown({ source }: { source: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
});
