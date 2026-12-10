import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bot, Check, X } from 'lucide-react';
import type { CreateQuestion } from '@cortex/shared';
import { generateQuestions, getAiSettings } from '../api/ai';
import { createQuestion } from '../api/questions';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { Thinking } from './Thinking';
import { saveQueue } from '../lib/trainQueue';

type Draft = CreateQuestion & { _on: boolean; _show: boolean };

const DIFFS = [
  ['mixed', 'Variada'],
  ['easy', 'Fácil'],
  ['medium', 'Média'],
  ['hard', 'Difícil'],
] as const;

/** Gera questões com a IA da pessoa, deixa revisar e só então grava no banco. */
export function AiQuestionGenerator({ topicId, initialTheme = '' }: { topicId: string; initialTheme?: string }) {
  const navigate = useNavigate();
  const ai = useLoad((s) => getAiSettings(s), []);
  const [theme, setTheme] = useState(initialTheme);
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<(typeof DIFFS)[number][0]>('mixed');
  const [tf, setTf] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState<'gen' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (ai.loading && !ai.data) return null;
  if (!ai.data?.configured) {
    return (
      <section className="panel stack" aria-labelledby="ai-gen-title">
        <h2 id="ai-gen-title">
          <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Gerar com IA
        </h2>
        <p className="muted">
          Crie questões novas sobre qualquer tema com a sua própria chave de IA (a da NVIDIA é gratuita).
        </p>
        <div className="actions">
          <Link to="/settings#ia" className="button primary">
            Cadastrar minha chave
          </Link>
        </div>
      </section>
    );
  }

  async function generate() {
    setBusy('gen');
    setError(null);
    setInfo(null);
    setDrafts([]);
    try {
      const r = await generateQuestions({
        theme: theme.trim(),
        count,
        difficulty,
        types: tf ? ['single', 'true_false'] : ['single'],
      });
      setDrafts(r.drafts.map((d) => ({ ...d, _on: true, _show: false })));
      if (r.dropped > 0) setInfo(`${r.dropped} ${r.dropped === 1 ? 'questão veio' : 'questões vieram'} fora do formato e foi descartada.`);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function save(train: boolean) {
    const chosen = drafts.filter((d) => d._on);
    if (chosen.length === 0) return;
    setBusy('save');
    setError(null);
    try {
      const ids: string[] = [];
      for (const d of chosen) {
        const { _on, _show, ...body } = d;
        void _on;
        void _show;
        const created = await createQuestion({ ...body, ...(topicId ? { topicId } : {}) } as CreateQuestion);
        ids.push(created.id);
      }
      if (train) {
        saveQueue(ids);
        void navigate(`/questions/${ids[0]}/practice`);
        return;
      }
      setDrafts([]);
      setInfo(`${ids.length} ${ids.length === 1 ? 'questão salva' : 'questões salvas'} no banco.`);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  const reveal = (i: number) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, _show: !x._show } : x)));
  const toggle = (i: number) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, _on: !x._on } : x)));
  const selected = drafts.filter((d) => d._on).length;

  return (
    <section className="panel stack" aria-labelledby="ai-gen-title">
      <h2 id="ai-gen-title">
        <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Gerar com IA
      </h2>
      <p className="muted">
        Escreva um tema e a IA cria questões novas. Você revisa antes de salvar
        {topicId ? ' (elas entram no tema escolhido acima)' : ' (escolha trilha e tema acima para organizá-las)'}.
      </p>

      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
      >
        <label htmlFor="ai-theme">Tema</label>
        <input
          id="ai-theme"
          required
          minLength={2}
          maxLength={200}
          placeholder="Ex.: S3 e classes de armazenamento"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
        />
        <div className="filters">
          <div>
            <label htmlFor="ai-count">Quantidade</label>
            <select id="ai-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[3, 5, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ai-diff">Dificuldade</label>
            <select id="ai-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
              {DIFFS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={tf} onChange={(e) => setTf(e.target.checked)} /> Incluir verdadeiro ou falso
        </label>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy !== null || theme.trim().length < 2}>
            {busy === 'gen' ? 'Gerando… (pode levar até um minuto)' : 'Gerar questões'}
          </button>
        </div>
      </form>

      {busy === 'gen' && <Thinking text="Criando as questões…" />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="success" role="status">
          {info}
        </p>
      )}

      {drafts.length > 0 && (
        <div className="stack">
          <ul className="q-list">
            {drafts.map((d, i) => (
              <li key={i} className="q-card" data-difficulty={d.difficulty} style={{ opacity: d._on ? 1 : 0.5 }}>
                <label className="check">
                  <input type="checkbox" checked={d._on} onChange={() => toggle(i)} />
                  <strong>{d.statementMd}</strong>
                </label>
                {d.type === 'single' && (
                  <ul className="ai-options">
                    {d.options.map((o, j) => (
                      <li key={j} className={d._show && o.isCorrect ? 'ai-correct' : undefined}>
                        {d._show ? (
                          o.isCorrect ? <Check size={14} aria-label="Correta" /> : <X size={14} aria-hidden="true" />
                        ) : (
                          <span className="ai-bullet" aria-hidden="true">
                            {String.fromCharCode(65 + j)})
                          </span>
                        )}{' '}
                        {o.textMd}
                      </li>
                    ))}
                  </ul>
                )}
                {d.type === 'true_false' && <p className="muted">Verdadeiro ou falso?{d._show && ` Resposta: ${d.correctAnswer ? 'Verdadeiro' : 'Falso'}`}</p>}
                {d._show && d.explanationMd && <p className="muted">{d.explanationMd}</p>}
                <button type="button" className="ai-reveal" onClick={() => reveal(i)}>
                  {d._show ? 'Esconder resposta' : 'Mostrar resposta'}
                </button>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="primary" disabled={busy !== null || selected === 0} onClick={() => void save(true)}>
              {busy === 'save' ? 'Salvando…' : `Salvar ${selected} e treinar`}
            </button>
            <button type="button" disabled={busy !== null || selected === 0} onClick={() => void save(false)}>
              Só salvar no banco
            </button>
            <button type="button" disabled={busy !== null} onClick={() => setDrafts([])}>
              Descartar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
