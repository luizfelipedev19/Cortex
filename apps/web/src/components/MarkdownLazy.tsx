import { lazy, Suspense } from 'react';

// Em módulo separado de Markdown.tsx para o highlight.js ficar fora do bundle inicial.
const Markdown = lazy(() => import('./Markdown'));

export function LazyMarkdown({ source }: { source: string }) {
  return (
    <Suspense
      fallback={
        <p className="status" role="status">
          Carregando…
        </p>
      }
    >
      <Markdown source={source} />
    </Suspense>
  );
}
