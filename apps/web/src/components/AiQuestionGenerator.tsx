import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bot, Check, X } from 'lucide-react';
import type { CreateQuestion } from '@cortex/shared';
import { generateQuestions, getAiSettings } from '../api/ai';
import { bulkQuestions, createCollection, listCollections } from '../api/questionCollections';
import { createQuestion } from '../api/questions';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { Thinking } from './Thinking';
import { saveQueue } from '../lib/trainQueue';

type Draft = CreateQuestion & { _on: boolean; _show: boolean };

/** Cada pedido à IA gera até 10 questões (cabe no tempo e no limite do modelo); quantidades maiores viram vários pedidos. */
const BATCH = 10;
const MAX_AI = 50;
const QUICK = [5, 10, 20, 30] as const;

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
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stop = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [collName, setCollName] = useState('');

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
    const total = Math.min(MAX_AI, Math.max(1, Math.floor(count) || 1));
    setBusy('gen');
    setError(null);
    setInfo(null);
    setDrafts([]);
    stop.current = false;
    const got: Draft[] = [];
    let dropped = 0;
    setProgress({ done: 0, total });
    try {
      while (got.length < total && !stop.current) {
        const need = Math.min(BATCH, total - got.length);
        const r = await generateQuestions({
          theme: theme.trim(),
          count: need,
          difficulty,
          types: tf ? ['single', 'true_false'] : ['single'],
          // Enunciados já criados: a IA não os repete nos lotes seguintes.
          avoid: got.slice(-40).map((d) => d.statementMd.slice(0, 300)),
        });
        dropped += r.dropped;
        const seen = new Set(got.map((d) => d.statementMd.trim().toLowerCase()));
        for (const d of r.drafts) {
          const key = d.statementMd.trim().toLowerCase();
          if (!seen.has(key) && got.length < total) {
            seen.add(key);
            got.push({ ...d, _on: true, _show: false });
          }
        }
        setDrafts([...got]);
        setProgress({ done: got.length, total });
        // Lote sem nada aproveitável: para, em vez de insistir.
        if (r.drafts.length === 0) break;
      }
      const missing = total - got.length;
      const notes: string[] = [];
      if (dropped > 0) notes.push(`${dropped} ${dropped === 1 ? 'questão veio' : 'questões vieram'} fora do formato e foi descartada.`);
      if (missing > 0 && got.length > 0 && !stop.current) notes.push(`A IA gerou ${got.length} de ${total}. Gere de novo para completar.`);
      if (notes.length) setInfo(notes.join(' '));
    } catch (err) {
      setError(got.length > 0 ? `${aiErrorText(err)} As ${got.length} questões já geradas foram mantidas.` : aiErrorText(err));
    } finally {
      setBusy(null);
      setProgress(null);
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
      // Tudo o que veio desta geração vai para uma coleção (nova, ou a existente com o mesmo nome).
      const name = (collName.trim() || defaultCollName()).slice(0, 120);
      const existing = (await listCollections()).items.find((c) => c.name.toLowerCase() === name.toLowerCase());
      const collection = existing ?? (await createCollection(name));
      await bulkQuestions({ action: 'move', ids, collectionId: collection.id });
      if (train) {
        saveQueue(ids);
        void navigate(`/questions/${ids[0]}/practice`);
        return;
      }
      setDrafts([]);
      setInfo(`${ids.length} ${ids.length === 1 ? 'questão salva' : 'questões salvas'} na coleção “${name}”.`);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  const reveal = (i: number) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, _show: !x._show } : x)));
  const defaultCollName = () => `${theme.trim() || 'IA'} · ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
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
            <label htmlFor="ai-count">Quantidade (até {MAX_AI})</label>
            <input
              id="ai-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_AI}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
            <div className="count-row">
              {QUICK.map((n) => (
                <button key={n} type="button" className="choice" aria-pressed={count === n} onClick={() => setCount(n)}>
                  {n}
                </button>
              ))}
            </div>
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
            {busy === 'gen' ? 'Gerando…' : `Gerar ${Math.min(MAX_AI, Math.max(1, Math.floor(count) || 1))} questões`}
          </button>
        </div>
      </form>

      {busy === 'gen' && (
        <>
          <Thinking text={progress ? `Criando as questões… ${progress.done} de ${progress.total}` : 'Criando as questões…'} />
          {progress && progress.total > BATCH && (
            <div>
              <button type="button" onClick={() => (stop.current = true)}>
                Parar e ficar com as {progress.done} já geradas
              </button>
            </div>
          )}
        </>
      )}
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
          <div className="field-block">
            <label htmlFor="ai-coll">Salvar na coleção</label>
            <input id="ai-coll" maxLength={120} placeholder={defaultCollName()} value={collName} onChange={(e) => setCollName(e.target.value)} />
          </div>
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
