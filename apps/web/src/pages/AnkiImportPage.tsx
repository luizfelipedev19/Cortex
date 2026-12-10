import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { FileUp } from 'lucide-react';
import { createCard } from '../api/cards';
import { parseAnki } from '../lib/ankiImport';
import type { AnkiParse } from '../lib/ankiImport';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_CARDS = 3000;
const PARALLEL = 4;

/** Importa baralhos do Anki exportados como "Notas em texto simples" (.txt) ou CSV. */
export function AnkiImportPage() {
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<AnkiParse | null>(null);
  const [tag, setTag] = useState('anki');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; failed: number; total: number } | null>(null);
  const [finished, setFinished] = useState<{ ok: number; failed: number } | null>(null);
  const cancel = useRef(false);

  async function onPick(file: File | undefined) {
    setError(null);
    setParsed(null);
    setFinished(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError('Arquivo grande demais (máximo de 8 MB).');
      return;
    }
    if (/\.(apkg|colpkg)$/i.test(file.name)) {
      setError('Arquivos .apkg não são lidos diretamente. No Anki, use Arquivo → Exportar → “Notas em texto simples (.txt)” e envie esse arquivo.');
      return;
    }
    setFileName(file.name);
    const result = parseAnki(await file.text(), tag.trim() ? [tag.trim().slice(0, 64)] : []);
    if (result.cards.length === 0) setError('Nenhum card encontrado. Confira se o arquivo tem frente e verso em colunas separadas.');
    else if (result.cards.length > MAX_CARDS) setError(`O arquivo tem ${result.cards.length} cards; o máximo por importação é ${MAX_CARDS}. Divida o baralho.`);
    else setParsed(result);
  }

  async function run() {
    if (!parsed) return;
    cancel.current = false;
    const cards = parsed.cards.map((c) => ({ ...c, tags: [...new Set([...(tag.trim() ? [tag.trim().slice(0, 64)] : []), ...(c.tags ?? []).filter((t) => t !== 'anki')])].slice(0, 20) }));
    let next = 0;
    let ok = 0;
    let failed = 0;
    setProgress({ done: 0, failed: 0, total: cards.length });
    // Alguns pedidos em paralelo: rápido sem sobrecarregar o servidor.
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        while (!cancel.current) {
          const i = next++;
          if (i >= cards.length) return;
          try {
            await createCard(cards[i]!);
            ok++;
          } catch {
            failed++;
          }
          setProgress({ done: ok + failed, failed, total: cards.length });
        }
      }),
    );
    setProgress(null);
    setFinished({ ok, failed });
  }

  const busy = progress !== null;
  return (
    <div className="page stack">
      <h1>Importar do Anki</h1>
      <section className="panel stack">
        <p className="muted">
          No Anki: <strong>Arquivo → Exportar</strong>, formato <strong>“Notas em texto simples (.txt)”</strong> (marque “incluir HTML” e “incluir tags”).
          Também aceita CSV com frente, verso e tags. Cards de lacuna ({'{{c1::…}}'}) são mantidos; imagens e áudio ficam de fora.
        </p>
        <label htmlFor="anki-tag">Tag para marcar os cards importados</label>
        <input id="anki-tag" maxLength={64} value={tag} disabled={busy} onChange={(e) => setTag(e.target.value)} />
        <label htmlFor="anki-file">Arquivo</label>
        <input id="anki-file" type="file" accept=".txt,.csv,.tsv,.apkg,text/plain,text/csv" disabled={busy} onChange={(e) => void onPick(e.target.files?.[0])} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {parsed && !finished && (
        <section className="panel stack" aria-labelledby="anki-prev">
          <h2 id="anki-prev">
            <FileUp size={20} aria-hidden="true" /> {parsed.cards.length} cards de “{fileName}”
          </h2>
          {parsed.skipped > 0 && <p className="muted">{parsed.skipped} linhas foram ignoradas (vazias ou sem verso).</p>}
          <ul className="q-list">
            {parsed.cards.slice(0, 4).map((c, i) => (
              <li key={i} className="q-card">
                <strong>{c.type === 'cloze' ? 'Lacuna' : 'Pergunta'}</strong>
                <span>{c.frontMd.slice(0, 160)}</span>
                {c.type === 'basic' && <span className="muted">{c.backMd.slice(0, 160)}</span>}
              </li>
            ))}
          </ul>
          {parsed.cards.length > 4 && <p className="muted">… e mais {parsed.cards.length - 4}.</p>}
          {progress && (
            <div>
              <div className="xp-bar" role="progressbar" aria-valuenow={Math.round((progress.done / progress.total) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da importação">
                <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
              <p className="muted" role="status">
                Importando… {progress.done} de {progress.total}
                {progress.failed > 0 && ` (${progress.failed} com erro)`}
              </p>
            </div>
          )}
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void run()}>
              {busy ? 'Importando…' : `Importar ${parsed.cards.length} cards`}
            </button>
            {busy && (
              <button type="button" onClick={() => (cancel.current = true)}>
                Parar
              </button>
            )}
          </div>
        </section>
      )}

      {finished && (
        <section className="panel stack">
          <p className={finished.failed ? 'warning' : 'success'} role="status">
            {finished.ok} {finished.ok === 1 ? 'card importado' : 'cards importados'}
            {finished.failed > 0 && `, ${finished.failed} não puderam ser salvos`}.
          </p>
          <div className="actions">
            <Link to="/cards" className="button primary">
              Ver meus cards
            </Link>
            <Link to="/review" className="button">
              Revisar agora
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
