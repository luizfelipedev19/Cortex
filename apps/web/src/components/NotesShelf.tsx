import { Link } from 'react-router';
import { FileText, Pin } from 'lucide-react';
import { listNotes } from '../api/notes';
import { useLoad } from '../hooks/useLoad';

/** Início: notas fixadas e as editadas por último ("continue de onde parou"). */
export function NotesShelf() {
  const recent = useLoad((s) => listNotes({ pageSize: 4 }, s), []);
  const pinned = useLoad((s) => listNotes({ pinned: 'true', pageSize: 6 }, s), []);
  const pinnedItems = pinned.data?.items ?? [];
  const pinnedIds = new Set(pinnedItems.map((n) => n.id));
  const recentItems = (recent.data?.items ?? []).filter((n) => !pinnedIds.has(n.id)).slice(0, 3);
  if (pinnedItems.length === 0 && recentItems.length === 0) return null;

  return (
    <section className="shelf" aria-labelledby="shelf-title">
      <h2 id="shelf-title">Suas notas</h2>
      <ul className="page-grid">
        {pinnedItems.map((n) => (
          <li key={n.id}>
            <Link to={`/docs/${n.id}`} className="page-card">
              <Pin size={16} strokeWidth={1.75} aria-label="Fixada" />
              <span>{n.title}</span>
            </Link>
          </li>
        ))}
        {recentItems.map((n) => (
          <li key={n.id}>
            <Link to={`/docs/${n.id}`} className="page-card">
              <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>{n.title}</span>
              <small className="muted">continuar</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
