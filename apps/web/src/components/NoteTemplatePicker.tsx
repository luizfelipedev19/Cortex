import { NOTE_TEMPLATES } from '../lib/noteTemplates';
import type { NoteTemplate } from '../lib/noteTemplates';

/** Modelos de nota para quem não quer começar do zero. Só aparece numa nota nova e vazia. */
export function NoteTemplatePicker({ onPick }: { onPick: (t: NoteTemplate) => void }) {
  return (
    <section className="stack" aria-labelledby="tpl-title">
      <h2 id="tpl-title" className="h3">
        Começar de um modelo
      </h2>
      <ul className="templates">
        {NOTE_TEMPLATES.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => onPick(t)}>
              <strong>{t.name}</strong>
              <span className="muted">{t.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
