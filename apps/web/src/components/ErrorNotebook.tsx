import { useState } from 'react';
import { Link } from 'react-router';
import { NotebookPen } from 'lucide-react';
import { createCard } from '../api/cards';
import { errorText } from '../hooks/useLoad';

/**
 * Caderno de erros (sem IA): a pessoa explica com as próprias palavras por que errou e qual é o raciocínio certo.
 * Escrever é o que fixa; o texto vira um card de revisão com a tag "caderno-de-erros".
 */
export function ErrorNotebook({ statementMd, correctText, topicId }: { statementMd: string; correctText: string; topicId: string | null }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const back = `${text.trim()}${correctText ? `\n\n**Resposta certa:** ${correctText}` : ''}`;
      await createCard({ type: 'basic', frontMd: statementMd.slice(0, 4000), backMd: back, tags: ['caderno-de-erros'], ...(topicId ? { topicId } : {}) });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="success" role="status">
        Salvo no caderno de erros e na sua fila de revisão. <Link to="/cards?tag=caderno-de-erros">Abrir o caderno</Link>
      </p>
    );
  }
  return (
    <div className="stack">
      <label htmlFor="err-nb">
        <NotebookPen size={16} strokeWidth={1.75} aria-hidden="true" /> Caderno de erros: explique com suas palavras
      </label>
      <textarea
        id="err-nb"
        rows={3}
        maxLength={4000}
        placeholder="Por que errei? Qual é o raciocínio certo? Como não errar de novo?"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" disabled={busy || text.trim().length < 5} onClick={() => void save()}>
          {busy ? 'Salvando…' : 'Salvar no caderno de erros'}
        </button>
      </div>
    </div>
  );
}
