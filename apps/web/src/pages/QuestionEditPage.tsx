import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { Difficulty, QuestionDetail, QuestionType } from '@cortex/shared';
import { createQuestion, getQuestion, updateQuestion } from '../api/questions';
import { ApiError } from '../api/client';
import { MarkdownEditor } from '../components/MarkdownEditor';
import { TagInput } from '../components/TagInput';
import { TopicPicker } from '../components/TopicPicker';
import { errorText, useLoad } from '../hooks/useLoad';
import { DIFFICULTY_LABEL, QUESTION_TYPE_LABEL } from './questionLabels';
import {
  MAX_OPTIONS,
  answerKeyChanged,
  buildCreateBody,
  buildUpdateBody,
  emptyOption,
  initialFormState,
  onlyOptionTextChanged,
  validateQuestionForm,
} from './questionValidation';
import type { QuestionFormState, QuestionPrefill } from './questionValidation';

export function QuestionEditPage() {
  const { id } = useParams();
  const { state } = useLocation() as { state: QuestionPrefill | null };
  const { data, error } = useLoad(
    (s) => (id ? getQuestion(id, s) : Promise.resolve(undefined)),
    [id],
  );

  // `data` pode ser o da questão anterior enquanto o novo id carrega.
  const current = data?.id === id ? data : undefined;
  if (id && !current && error === null) {
    return (
      <p className="status" role="status">
        Carregando…
      </p>
    );
  }
  if (id && error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  return <QuestionForm key={id ?? 'new'} question={current} prefill={id ? null : state} />;
}

function QuestionForm({
  question,
  prefill,
}: {
  question?: QuestionDetail;
  prefill: QuestionPrefill | null;
}) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState<QuestionDetail | undefined>(question);
  const [form, setForm] = useState<QuestionFormState>(() => initialFormState(question, prefill));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const set = <K extends keyof QuestionFormState>(key: K, value: QuestionFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const isChoice = form.type === 'single' || form.type === 'multiple';
  const staleWarning =
    !!saved && saved.stats.attempts > 0 && answerKeyChanged(saved, form);
  const textOnlyNote =
    !!saved && saved.stats.attempts > 0 && onlyOptionTextChanged(saved, form);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function setOptions(fn: (opts: QuestionFormState['options']) => QuestionFormState['options']) {
    setForm((f) => ({ ...f, options: fn(f.options) }));
  }

  function toggleCorrect(key: string) {
    setOptions((opts) =>
      opts.map((o) =>
        form.type === 'single'
          ? { ...o, isCorrect: o.key === key }
          : o.key === key
            ? { ...o, isCorrect: !o.isCorrect }
            : o,
      ),
    );
  }

  function move(index: number, delta: -1 | 1) {
    setOptions((opts) => {
      const to = index + delta;
      if (to < 0 || to >= opts.length) return opts;
      const next = [...opts];
      [next[index], next[to]] = [next[to]!, next[index]!];
      return next;
    });
  }

  async function save() {
    if (saving) return;
    const invalid = validateQuestionForm(form);
    if (invalid) {
      setError(errorText(new ApiError(400, invalid)));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(false);
    try {
      if (saved) {
        const updated = await updateQuestion(saved.id, buildUpdateBody(form));
        setSaved(updated);
        // Reaplica o retorno: as opções novas passam a ter id.
        setForm(initialFormState(updated));
        setNotice(true);
        setSaving(false);
      } else {
        const created = await createQuestion(buildCreateBody(form));
        void navigate(`/questions/${created.id}/edit`, { replace: true });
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
    <form className="page stack" onSubmit={onSubmit} noValidate>
      <h1>{saved ? 'Editar questão' : 'Nova questão'}</h1>

      <label htmlFor="q-type">Tipo</label>
      <select
        id="q-type"
        value={form.type}
        disabled={!!saved}
        onChange={(e) => set('type', e.target.value as QuestionType)}
      >
        {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map((t) => (
          <option key={t} value={t}>
            {QUESTION_TYPE_LABEL[t]}
          </option>
        ))}
      </select>
      {saved && <p className="muted">O tipo não pode ser alterado depois de criado.</p>}

      {form.noteId && (
        <p>
          Origem: <Link to={`/notes/${form.noteId}`}>ver nota</Link>
        </p>
      )}

      <MarkdownEditor
        id="q-statement"
        label="Enunciado (Markdown)"
        value={form.statementMd}
        onChange={(v) => set('statementMd', v)}
      />

      {isChoice && (
        <fieldset className="stack">
          <legend>
            Opções ({form.type === 'single' ? 'marque a correta' : 'marque as corretas'})
          </legend>
          <ol className="rows">
            {form.options.map((o, i) => (
              <li key={o.key} className="row">
                <input
                  type={form.type === 'single' ? 'radio' : 'checkbox'}
                  name="q-correct"
                  checked={o.isCorrect}
                  onChange={() => toggleCorrect(o.key)}
                  aria-label={`Opção ${i + 1} é correta`}
                />
                <textarea
                  className="grow"
                  rows={2}
                  value={o.textMd}
                  maxLength={4000}
                  aria-label={`Texto da opção ${i + 1}`}
                  onChange={(e) =>
                    setOptions((opts) =>
                      opts.map((x) => (x.key === o.key ? { ...x, textMd: e.target.value } : x)),
                    )
                  }
                />
                <button
                  type="button"
                  disabled={i === 0}
                  aria-label={`Subir opção ${i + 1}`}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={i === form.options.length - 1}
                  aria-label={`Descer opção ${i + 1}`}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={form.options.length <= 2}
                  aria-label={`Remover opção ${i + 1}`}
                  onClick={() => setOptions((opts) => opts.filter((x) => x.key !== o.key))}
                >
                  Remover
                </button>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button
              type="button"
              disabled={form.options.length >= MAX_OPTIONS}
              onClick={() => setOptions((opts) => [...opts, emptyOption()])}
            >
              Adicionar opção
            </button>
            <p className="muted grow">De 2 a {MAX_OPTIONS} opções. Markdown simples.</p>
          </div>
        </fieldset>
      )}

      {form.type === 'true_false' && (
        <fieldset>
          <legend>Resposta correta</legend>
          <label className="check">
            <input
              type="radio"
              name="q-tf"
              checked={form.correctAnswer}
              onChange={() => set('correctAnswer', true)}
            />
            Verdadeiro
          </label>
          <label className="check">
            <input
              type="radio"
              name="q-tf"
              checked={!form.correctAnswer}
              onChange={() => set('correctAnswer', false)}
            />
            Falso
          </label>
        </fieldset>
      )}

      {form.type === 'essay' && (
        <MarkdownEditor
          id="q-answer"
          label="Resposta modelo (Markdown)"
          value={form.answerMd}
          onChange={(v) => set('answerMd', v)}
        />
      )}

      {staleWarning && (
        <p className="error" role="status">
          Esta questão já tem {saved.stats.attempts} tentativa(s). Mudar o conjunto de opções ou
          qual está correta marca as tentativas antigas como desatualizadas.
        </p>
      )}
      {textOnlyNote && (
        <p className="muted" role="status">
          Alterar só o texto de uma opção não marca as tentativas como desatualizadas, mesmo que
          mude o sentido.
        </p>
      )}

      <MarkdownEditor
        id="q-explanation"
        label="Explicação (Markdown, opcional)"
        value={form.explanationMd}
        onChange={(v) => set('explanationMd', v)}
      />

      <div className="filters">
        <div>
          <label htmlFor="q-difficulty">Dificuldade</label>
          <select
            id="q-difficulty"
            value={form.difficulty}
            onChange={(e) => set('difficulty', e.target.value as Difficulty)}
          >
            {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABEL[d]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="q-weight">Peso (1 a 100)</label>
          <input
            id="q-weight"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            value={form.weight}
            onChange={(e) => set('weight', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="q-source">Fonte</label>
          <input
            id="q-source"
            value={form.source}
            maxLength={200}
            onChange={(e) => set('source', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="q-year">Ano</label>
          <input
            id="q-year"
            type="number"
            inputMode="numeric"
            min={1900}
            max={2100}
            value={form.year}
            onChange={(e) => set('year', e.target.value)}
          />
        </div>
      </div>

      <TopicPicker
        idPrefix="question"
        value={form.topicId ? [form.topicId] : []}
        // Tema único: ao marcar outro, ele substitui o atual.
        onChange={(ids) => set('topicId', ids.find((x) => x !== form.topicId) ?? ids[0] ?? null)}
      />
      <TagInput id="q-tags" label="Tags" value={form.tags} onChange={(t) => set('tags', t)} />

      {error && (
        <p className="error" role="alert" tabIndex={-1} ref={errorRef}>
          {error}
        </p>
      )}
      {notice && (
        <p className="success" role="status">
          Questão salva.
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar (Ctrl+S)'}
        </button>
        <button type="button" onClick={() => void navigate('/questions')}>
          Voltar para a lista
        </button>
      </div>
    </form>
  );
}
