import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { listTags } from '../api/tags';

interface Props {
  id: string;
  label: string;
  value: string[];
  onChange: (tags: string[]) => void;
}

const MAX_TAGS = 20;

export function TagInput({ id, label, value, onChange }: Props) {
  const [text, setText] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const listId = useId();

  useEffect(() => {
    const q = text.trim().toLowerCase();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      listTags(q, ctrl.signal)
        .then((r) => setSuggestions(r.items.map((t) => t.name).filter((n) => !value.includes(n))))
        .catch(() => {
          if (!ctrl.signal.aborted) setSuggestions([]);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [text, value]);

  function add(raw: string) {
    const name = raw.trim().toLowerCase().slice(0, 64);
    setText('');
    if (!name || value.includes(name) || value.length >= MAX_TAGS) return;
    onChange([...value, name]);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(text);
    } else if (e.key === 'Backspace' && text === '' && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="tag-input">
      <label htmlFor={id}>{label}</label>
      <div className="chips">
        {value.map((t) => (
          <span key={t} className="chip">
            {t}
            <button
              type="button"
              aria-label={`Remover tag ${t}`}
              onClick={() => onChange(value.filter((x) => x !== t))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => text.trim() && add(text)}
          placeholder="Digite e pressione Enter"
          maxLength={64}
          autoComplete="off"
          aria-controls={suggestions.length ? listId : undefined}
        />
      </div>
      {suggestions.length > 0 && (
        <ul id={listId} className="suggestions" aria-label="Sugestões de tags">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}>
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
