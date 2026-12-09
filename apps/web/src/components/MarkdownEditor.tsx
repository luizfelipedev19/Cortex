import { useDeferredValue, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { ApiError } from '../api/client';
import { uploadNoteImage } from '../api/noteImages';
import { noteImageError, prepareNoteImage } from '../lib/noteImage';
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
  const fileRef = useRef<HTMLInputElement>(null);
  const [imgStatus, setImgStatus] = useState<string | null>(null);

  /** Reduz, envia e insere `![](url)` na posição do cursor. */
  async function addImages(files: File[]) {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length === 0) return;
    setImgStatus('Enviando imagem…');
    let text = '';
    try {
      for (const f of images) {
        const url = await uploadNoteImage(await prepareNoteImage(f));
        text += `
![imagem](${url})
`;
      }
      const el = ref.current;
      const at = el ? el.selectionEnd : value.length;
      onChange(value.slice(0, at) + text + value.slice(at));
      setImgStatus(null);
    } catch (err) {
      setImgStatus(err instanceof ApiError ? noteImageError(err.error) : noteImageError(''));
    }
  }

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
          <div className="md-tools">
            <button type="button" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={16} strokeWidth={1.75} aria-hidden="true" /> Imagem
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => {
                void addImages([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
            <span className="muted" role="status">
              {imgStatus ?? 'Cole ou arraste imagens para o texto.'}
            </span>
          </div>
          <textarea
            id={id}
            ref={ref}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              reportSelection();
            }}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              if (files.some((f) => f.type.startsWith('image/'))) {
                e.preventDefault();
                void addImages(files);
              }
            }}
            onDrop={(e) => {
              const files = [...e.dataTransfer.files];
              if (files.some((f) => f.type.startsWith('image/'))) {
                e.preventDefault();
                void addImages(files);
              }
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
