import { lazy, memo, Suspense } from 'react';

// Em módulo separado de Markdown.tsx para o highlight.js ficar fora do bundle inicial.
const Markdown = lazy(() => import('./Markdown'));

// memo: o enunciado/opções não devem ser reprocessados quando só o resto da página muda.
export const LazyMarkdown = memo(function LazyMarkdown({ source }: { source: string }) {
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
});
