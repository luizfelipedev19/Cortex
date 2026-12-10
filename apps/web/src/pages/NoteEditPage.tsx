import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { NoteTemplatePicker } from '../components/NoteTemplatePicker';
import type { Note } from '@cortex/shared';
import { createNote, getNote, updateNote } from '../api/notes';
import { FolderSelect } from '../components/FolderSelect';
import { MarkdownEditor } from '../components/MarkdownEditor';
import type { TextSelection } from '../components/MarkdownEditor';
import { TagInput } from '../components/TagInput';
import { TopicPicker } from '../components/TopicPicker';
import { errorText, useLoad } from '../hooks/useLoad';
import { Loading } from '../components/Loading';

export function NoteEditPage() {
  const { id } = useParams();
  const { data, error, loading } = useLoad(
    (s) => (id ? getNote(id, s) : Promise.resolve(undefined)),
    [id],
  );

  if (id && loading && !data) {
    return (
      <Loading />
    );
  }
  if (id && error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  return <NoteForm key={id ?? 'new'} note={data} />;
}

function NoteForm({ note }: { note?: Note }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [folderId, setFolderId] = useState<string | null>(note?.folderId ?? params.get('folder'));
  const [title, setTitle] = useState(note?.title ?? '');
  const [bodyMd, setBodyMd] = useState(note?.bodyMd ?? '');
  const [topicIds, setTopicIds] = useState<string[]>(note?.topicIds ?? []);
  const [tags, setTags] = useState<string[]>(note?.tags ?? []);
  const [sel, setSel] = useState<TextSelection>({ start: 0, end: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = bodyMd.slice(sel.start, sel.end);
  const hasSelection = selected.trim().length > 0;

  async function save(then: 'card' | 'question' | null = null) {
    if (saving) return;
    if (!title.trim()) {
      setError('Informe um título.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = { title, bodyMd, topicIds, tags, folderId };
      const saved = note ? await updateNote(note.id, body) : await createNote(body);
      if (then === 'card') {
        void navigate('/cards/new', {
          state: { frontMd: selected, noteId: saved.id, topicId: topicIds[0] },
        });
      } else if (then === 'question') {
        void navigate('/questions/new', {
          state: { statementMd: selected, noteId: saved.id, topicId: topicIds[0] },
        });
      } else {
        void navigate(`/notes/${saved.id}`);
      }
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  // Ctrl+S precisa ver o estado atual sem religar o listener a cada tecla.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save();
  }

  return (
    <form className="page stack" onSubmit={onSubmit}>
      <h1>{note ? 'Editar nota' : 'Nova nota'}</h1>
      <label htmlFor="note-title">Título</label>
      <input
        id="note-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        required
      />
      {!note && bodyMd.trim() === '' && (
        <NoteTemplatePicker
          onPick={(t) => {
            setBodyMd(t.bodyMd);
            setTitle((cur) => (cur.trim() === '' ? t.title : cur));
          }}
        />
      )}
      <MarkdownEditor
        id="note-body"
        label="Conteúdo (Markdown)"
        value={bodyMd}
        onChange={setBodyMd}
        onSelectionChange={setSel}
      />
      <FolderSelect id="note-folder" label="Pasta (Documentação)" value={folderId} onChange={setFolderId} />
      <TopicPicker idPrefix="note" value={topicIds} onChange={setTopicIds} />
      <TagInput id="note-tags" label="Tags" value={tags} onChange={setTags} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar (Ctrl+S)'}
        </button>
        <button type="button" disabled={!hasSelection || saving} onClick={() => void save('card')}>
          Salvar e criar card da seleção
        </button>
        <button type="button" disabled={!hasSelection || saving} onClick={() => void save('question')}>
          Salvar e criar questão da seleção
        </button>
        <button type="button" onClick={() => void navigate(note ? `/notes/${note.id}` : '/notes')}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
