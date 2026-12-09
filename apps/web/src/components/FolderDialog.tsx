import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

export const FOLDER_COLORS = [
  { value: '#0E7C86', name: 'Azul-petróleo' },
  { value: '#2E8B63', name: 'Verde' },
  { value: '#B7791F', name: 'Âmbar' },
  { value: '#C23B3B', name: 'Vermelho' },
  { value: '#7C5CD6', name: 'Roxo' },
  { value: '#D6457C', name: 'Rosa' },
  { value: '#3B6FD6', name: 'Azul' },
  { value: '#6B7C86', name: 'Cinza' },
] as const;

export const FOLDER_ICONS = [
  '📚', '📖', '📝', '🧠', '💡', '🎯', '🚀', '☁️', '💻', '🔒', '⚙️', '📊',
  '🧪', '🌎', '⚖️', '💰', '🏥', '🎓', '🔥', '⭐', '🛠️', '🗂️', '📐', '🎨',
] as const;

export interface FolderFormValue {
  name: string;
  color: string | null;
  icon: string | null;
}

interface Props {
  title: string;
  initial: FolderFormValue;
  submitLabel: string;
  onSubmit: (value: FolderFormValue) => void;
  onClose: () => void;
}

/** Diálogo modal nativo: Esc fecha e o foco fica preso dentro dele. */
export function FolderDialog({ title, initial, submitLabel, onSubmit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState<string | null>(initial.color);
  const [icon, setIcon] = useState<string | null>(initial.icon);

  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) onSubmit({ name: name.trim(), color, icon });
  }

  return (
    <dialog ref={ref} className="dialog folder-dialog" onClose={onClose} aria-labelledby="folder-dlg-title">
      <form className="stack" onSubmit={submit}>
        <h2 id="folder-dlg-title">{title}</h2>

        <div className="folder-preview" style={color ? { ['--fc' as string]: color } : undefined} aria-hidden="true">
          <span className="folder-preview-tile">{icon ?? '📁'}</span>
          <strong>{name.trim() || 'Nome da pasta'}</strong>
        </div>

        <label htmlFor="folder-name">Nome</label>
        <input
          id="folder-name"
          value={name}
          maxLength={120}
          autoFocus
          required
          onChange={(e) => setName(e.target.value)}
        />

        <fieldset>
          <legend>Ícone</legend>
          <div className="emoji-grid" role="radiogroup" aria-label="Ícone da pasta">
            <button
              type="button"
              role="radio"
              aria-checked={icon === null}
              aria-label="Sem ícone"
              className="emoji-btn"
              onClick={() => setIcon(null)}
            >
              📁
            </button>
            {FOLDER_ICONS.map((e) => (
              <button
                key={e}
                type="button"
                role="radio"
                aria-checked={icon === e}
                aria-label={`Ícone ${e}`}
                className="emoji-btn"
                onClick={() => setIcon(e)}
              >
                {e}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Cor</legend>
          <div className="swatches" role="radiogroup" aria-label="Cor da pasta">
            <button
              type="button"
              role="radio"
              aria-checked={color === null}
              aria-label="Sem cor"
              className="swatch swatch-none"
              onClick={() => setColor(null)}
            />
            {FOLDER_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={color?.toLowerCase() === c.value.toLowerCase()}
                aria-label={c.name}
                title={c.name}
                className="swatch"
                style={{ background: c.value }}
                onClick={() => setColor(c.value)}
              />
            ))}
            <label className="swatch-custom">
              <span className="sr-only">Outra cor</span>
              <input type="color" value={color ?? '#0e7c86'} onChange={(e) => setColor(e.target.value)} />
            </label>
          </div>
        </fieldset>

        <div className="actions">
          <button type="submit" className="primary" disabled={!name.trim()}>
            {submitLabel}
          </button>
          <button type="button" onClick={() => ref.current?.close()}>
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
