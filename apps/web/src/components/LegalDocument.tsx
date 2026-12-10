import { Link } from 'react-router';
import { LEGAL } from '../lib/legalContent';
import type { Doc } from '../lib/legalContent';
import { parseInline } from '../lib/legalFormat';

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((i, k) =>
        i.kind === 'bold' ? <strong key={k}>{i.text}</strong> : i.kind === 'todo' ? <mark key={k} className="todo">{i.text}</mark> : <span key={k}>{i.text}</span>,
      )}
    </>
  );
}

/** Documento legal (Termos ou Política): índice, seções e versão. Lê o texto de lib/legalContent. */
export function LegalDocument({ doc, other }: { doc: Doc; other: { to: string; label: string } }) {
  return (
    <main className="legal">
      <article className="stack">
        <p>
          <Link to="/login">← Voltar</Link>
        </p>
        <h1>{doc.title}</h1>
        <p className="muted">
          {LEGAL.product} · versão de {LEGAL.updatedLabel}
        </p>
        <p>{doc.intro}</p>
        <nav aria-label="Índice" className="legal-toc">
          <ol>
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.title.replace(/^\d+\.\s*/, '')}</a>
              </li>
            ))}
          </ol>
        </nav>
        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} className="stack">
            <h2>{s.title}</h2>
            {s.blocks.map((b, i) =>
              'p' in b ? (
                <p key={i}>
                  <Inline text={b.p} />
                </p>
              ) : 'ul' in b ? (
                <ul key={i}>
                  {b.ul.map((li, j) => (
                    <li key={j}>
                      <Inline text={li} />
                    </li>
                  ))}
                </ul>
              ) : (
                <h3 key={i}>{b.h3}</h3>
              ),
            )}
          </section>
        ))}
        <p className="muted">
          Veja também: <Link to={other.to}>{other.label}</Link>
        </p>
      </article>
    </main>
  );
}
