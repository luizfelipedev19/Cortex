import { useState } from 'react';
import { Link } from 'react-router';
import { Lightbulb } from 'lucide-react';
import type { ExplainMistake } from '@cortex/shared';
import { chatAboutQuestion, explainMistake } from '../api/ai';
import { ApiError } from '../api/client';
import { aiErrorText } from '../lib/aiErrors';
import { Thinking } from './Thinking';
import { LazyMarkdown } from './MarkdownLazy';

/** "Por que errei?": a IA da pessoa explica o raciocínio certo e sugere o que revisar. */
export function WhyWrong({ questionId, answer }: { questionId: string; answer: ExplainMistake }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [msgs, setMsgs] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      setText((await explainMistake(questionId, answer)).explanationMd);
    } catch (err) {
      if (err instanceof ApiError && err.error === 'ai_not_configured') setNeedsKey(true);
      else setError(aiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function ask2() {
    const content = question.trim();
    if (!content || asking || !text) return;
    // A explicação inicial entra como primeira fala do tutor, para a conversa continuar dela.
    const base = msgs.length === 0 ? [{ role: 'assistant' as const, content: text.slice(0, 1900) }] : msgs;
    const next = [...base, { role: 'user' as const, content }];
    setMsgs(next);
    setQuestion('');
    setAsking(true);
    setError(null);
    try {
      const r = await chatAboutQuestion(questionId, next.slice(-10));
      setMsgs([...next, { role: 'assistant', content: r.reply }]);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setAsking(false);
    }
  }

  if (needsKey) {
    return (
      <p className="muted" role="status">
        Bloqueado: para ver a explicação da IA, configure uma credencial em <Link to="/settings?aba=ia">Configurações → Inteligência artificial</Link>.
      </p>
    );
  }
  return (
    <div className="stack">
      {!text && (
        <div>
          <button type="button" disabled={busy} onClick={() => void ask()}>
            <Lightbulb size={16} strokeWidth={1.75} aria-hidden="true" /> Por que errei?
          </button>
        </div>
      )}
      {busy && <Thinking text="O tutor está analisando o seu erro…" />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {text && (
        <div className="panel stack">
          <h2>
            <Lightbulb size={18} strokeWidth={1.75} aria-hidden="true" /> Explicação da IA
          </h2>
          <LazyMarkdown source={text} />
          {msgs
            .filter((m, i) => !(i === 0 && m.role === 'assistant'))
            .map((m, i) => (
              <div key={i} className={`chat-msg chat-${m.role}`}>
                {m.role === 'assistant' ? <LazyMarkdown source={m.content} /> : <p>{m.content}</p>}
              </div>
            ))}
          {asking && <Thinking text="O tutor está pensando…" />}
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask2();
            }}
          >
            <label htmlFor="why-q" className="sr-only">
              Sua dúvida sobre esta questão
            </label>
            <input id="why-q" value={question} maxLength={2000} placeholder="Ficou com dúvida? Pergunte ao tutor" onChange={(e) => setQuestion(e.target.value)} />
            <button type="submit" disabled={asking || !question.trim()}>
              Perguntar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
