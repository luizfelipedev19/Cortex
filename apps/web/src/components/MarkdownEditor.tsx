import { useDeferredValue, useRef, useState } from 'react';
import { LazyMarkdown } from './MarkdownLazy';

export interface TextSelection {
  start: number;
  end: number;
}

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSelectionChange?: (sel: TextSelection) => void;
}

export function MarkdownEditor({ id, label, value, onChange, onSelectionChange }: Props) {
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const ref = useRef<HTMLTextAreaElement>(null);
  const deferred = useDeferredValue(value);

  function reportSelection() {
    const el = ref.current;
    if (el && onSelectionChange) {
      onSelectionChange({ start: el.selectionStart, end: el.selectionEnd });
    }
  }

  return (
    <div className="md-editor" data-tab={tab}>
      <div className="md-tabs" role="tablist" aria-label="Modo do editor">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'edit'}
          onClick={() => setTab('edit')}
        >
          Editar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          onClick={() => setTab('preview')}
        >
          Visualizar
        </button>
      </div>
      <div className="md-panes">
        <div className="md-pane md-pane-edit">
          <label htmlFor={id}>{label}</label>
          <textarea
            id={id}
            ref={ref}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              reportSelection();
            }}
            onSelect={reportSelection}
            onKeyUp={reportSelection}
            onMouseUp={reportSelection}
            spellCheck
          />
        </div>
        <div className="md-pane md-pane-preview" aria-label="Pré-visualização">
          {deferred.trim() ? (
            <LazyMarkdown source={deferred} />
          ) : (
            <p className="muted">Nada para visualizar.</p>
          )}
        </div>
      </div>
    </div>
  );
}
