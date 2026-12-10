import { useState } from 'react';
import { Link } from 'react-router';
import { Lightbulb } from 'lucide-react';
import type { ExplainMistake } from '@cortex/shared';
import { explainMistake } from '../api/ai';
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

  if (needsKey) {
    return (
      <p className="muted" role="status">
        Para ver a explicação da IA, <Link to="/settings?aba=ia">cadastre sua chave de IA</Link>.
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
        </div>
      )}
    </div>
  );
}
