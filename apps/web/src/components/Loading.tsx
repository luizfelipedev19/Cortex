/** Carregamento em esqueleto: mostra a forma da página enquanto os dados chegam. */
export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="skeleton-page" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Carregando…</span>
      <div className="skeleton skeleton-title" aria-hidden="true" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton skeleton-row" style={{ width: `${92 - i * 9}%` }} aria-hidden="true" />
      ))}
    </div>
  );
}
