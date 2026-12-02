import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { QUESTION_CSV_HEADER } from '@cortex/shared';
import type { ExportQuery, ImportReport, QuestionType } from '@cortex/shared';
import { exportUrl, importQuestions } from '../api/questions';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { buildImportReportView } from './importReportView';
import { createRequestGate } from './requestGate';
import { QUESTION_TYPE_LABEL } from './questionLabels';

const MAX_FILE_BYTES = 5_000_000;

const JSON_EXAMPLE = `{
  "version": 1,
  "questions": [
    {
      "type": "single",
      "statementMd": "Qual é a capital do Brasil?",
      "options": [
        { "textMd": "Brasília", "isCorrect": true },
        { "textMd": "Rio de Janeiro", "isCorrect": false }
      ],
      "explanationMd": "",
      "difficulty": "medium",
      "weight": 1,
      "topic": "Geografia > Brasil",
      "tags": ["capitais"]
    }
  ]
}`;

// Todos os campos entre aspas, como o export gera.
const quote = (s: string) => `"${s.replaceAll('"', '""')}"`;
const CSV_EXAMPLE = (() => {
  const row: Record<string, string> = {
    type: 'single',
    statement_md: 'Qual é a capital do Brasil?',
    option1: 'Brasília',
    option2: 'Rio de Janeiro',
    correct: '1',
    difficulty: 'medium',
    weight: '1',
    topic: 'Geografia > Brasil',
    tags: 'capitais',
  };
  return [
    QUESTION_CSV_HEADER.map(quote).join(','),
    QUESTION_CSV_HEADER.map((c) => quote(row[c] ?? '')).join(','),
  ].join('\n');
})();

function CopyBlock({ id, title, text }: { id: string; title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" id={id}>
      <div className="row">
        <h3 className="grow">{title}</h3>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              .writeText(text)
              .then(() => setCopied(true))
              .catch(() => setCopied(false));
          }}
        >
          Copiar
        </button>
      </div>
      <pre className="code-sample" tabIndex={0} aria-label={title}>
        {text}
      </pre>
      <span className="sr-only" role="status">
        {copied ? 'Copiado.' : ''}
      </span>
    </div>
  );
}

function detectFormat(name: string): 'json' | 'csv' | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.json')) return 'json';
  return null;
}

type TracksLoad = ReturnType<typeof useLoad<Awaited<ReturnType<typeof listTracks>>>>;

function ImportSection({ tracks }: { tracks: TracksLoad }) {
  const [trackId, setTrackId] = useState('');
  const [format, setFormat] = useState<'json' | 'csv'>('json');
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const file = useRef<File | null>(null);
  const content = useRef<string | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const gate = useRef(createRequestGate()).current;
  useEffect(() => () => gate.invalidate(), [gate]);

  const view = useMemo(() => (report ? buildImportReportView(report) : null), [report]);

  function onFile(f: File | undefined) {
    gate.invalidate();
    file.current = null;
    content.current = null;
    setReport(null);
    setError(null);
    setFileError(null);
    setFileName('');
    if (!f) return;
    // Checa o tamanho antes de ler: não carrega arquivo gigante em memória.
    if (f.size > MAX_FILE_BYTES) {
      setFileError(
        `O arquivo tem ${(f.size / 1_000_000).toFixed(1)} MB; o limite é 5 MB. Divida em arquivos menores.`,
      );
      return;
    }
    file.current = f;
    setFileName(f.name);
    const detected = detectFormat(f.name);
    if (detected) setFormat(detected);
  }

  async function run(dryRun: boolean) {
    const f = file.current;
    if (!f || !trackId || busy) return;
    const token = gate.next();
    setBusy(true);
    setError(null);
    try {
      // Na confirmação reenvia o mesmo texto lido na simulação (o servidor não guarda estado).
      const text = content.current ?? (await f.text());
      if (!gate.isCurrent(token)) return;
      content.current = text;
      const r = await importQuestions({ format, trackId, content: text, dryRun });
      if (!gate.isCurrent(token)) return;
      setReport(r);
      setTimeout(() => reportRef.current?.focus(), 0);
    } catch (err) {
      if (gate.isCurrent(token)) setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel stack" aria-labelledby="import-title">
      <h2 id="import-title">Importar</h2>
      <p className="muted">
        Escolha a trilha de destino e um arquivo .json ou .csv (até 5 MB e 5000 questões). Primeiro
        fazemos uma simulação: nada é gravado se houver qualquer erro.{' '}
        <a href="#formato">Ver formato</a>
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(true);
        }}
      >
        <div>
          <label htmlFor="imp-track">Trilha de destino</label>
          <select
            id="imp-track"
            value={trackId}
            disabled={busy}
            onChange={(e) => {
              gate.invalidate();
              setTrackId(e.target.value);
              setReport(null);
            }}
            required
          >
            <option value="">Selecione…</option>
            {tracks.data?.items.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="imp-file">Arquivo</label>
          <input
            id="imp-file"
            type="file"
            accept=".json,.csv,application/json,text/csv"
            disabled={busy}
            aria-describedby={fileError ? 'imp-file-error' : undefined}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {fileName && <p className="muted">Selecionado: {fileName}</p>}
          {fileError && (
            <p className="error" id="imp-file-error" role="alert">
              {fileError}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="imp-format">Formato</label>
          <select
            id="imp-format"
            value={format}
            disabled={busy}
            onChange={(e) => {
              gate.invalidate();
              setFormat(e.target.value as 'json' | 'csv');
              setReport(null);
            }}
          >
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
          </select>
        </div>
        <button type="submit" className="primary" disabled={!fileName || !trackId || busy}>
          {busy ? 'Processando…' : 'Validar arquivo (simulação)'}
        </button>
      </form>

      {tracks.error !== null && (
        <p className="error" role="alert">
          {errorText(tracks.error)}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {errorText(error)}
        </p>
      )}

      {report && view && (
        <div className="stack" ref={reportRef} tabIndex={-1} aria-label="Relatório da importação">
          <p
            className={report.valid && view.errorRows.length === 0 ? 'success' : 'error'}
            role="status"
          >
            {report.created > 0 ? '✓ ' : report.valid ? '✓ ' : '✗ '}
            {view.summary}
          </p>

          {view.errorRows.length > 0 && (
            <>
              <h3>Erros</h3>
              <p className="muted">
                {view.errorsNote ?? `${view.errorRows.length} erro(s).`} Corrija o arquivo e valide de
                novo; nada foi gravado.
              </p>
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Erros encontrados no arquivo</caption>
                  <thead>
                    <tr>
                      <th scope="col">Linha</th>
                      <th scope="col">Campo</th>
                      <th scope="col">Código</th>
                      <th scope="col">Problema</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.errorRows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.row}</td>
                        <td>{r.field}</td>
                        <td>
                          <code>{r.code}</code>
                        </td>
                        <td className="wrap">{r.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {view.warningRows.length > 0 && (
            <>
              <h3>Avisos de duplicata</h3>
              <p className="muted">Não impedem a importação.</p>
              <ul>
                {view.warningRows.map((w) => (
                  <li key={w.key}>
                    {w.row === 'Arquivo' ? 'Arquivo' : `Linha ${w.row}`}: {w.text}
                  </li>
                ))}
              </ul>
            </>
          )}

          {view.preview.length > 0 && (
            <>
              <h3>Pré-visualização (primeiras {view.preview.length})</h3>
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Pré-visualização das questões</caption>
                  <thead>
                    <tr>
                      <th scope="col">Linha</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Enunciado</th>
                      <th scope="col">Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.preview.map((p) => (
                      <tr key={p.row}>
                        <td>{p.row}</td>
                        <td>{QUESTION_TYPE_LABEL[p.type]}</td>
                        <td className="wrap">{p.preview}</td>
                        <td className="wrap">{p.tags.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {view.canConfirm && (
            <div className="actions">
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void run(false)}
              >
                {busy ? 'Importando…' : 'Confirmar importação'}
              </button>
            </div>
          )}
          {view.created > 0 && (
            <div className="actions">
              <Link to="/questions" className="button primary">
                Ver questões
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ExportSection({ tracks }: { tracks: TracksLoad }) {
  const [format, setFormat] = useState<'json' | 'csv'>('json');
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');
  const [trackId, setTrackId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [tag, setTag] = useState('');
  const [type, setType] = useState('');
  const topics = useLoad(
    (s) => (trackId ? listTopics(trackId, s) : Promise.resolve({ items: [] })),
    [trackId],
  );
  const rows = useMemo(() => flattenTopics(topics.data?.items ?? []), [topics.data]);

  const params: Partial<ExportQuery> = {
    format,
    trackId: trackId || undefined,
    topicId: topicId || undefined,
    tag: tag.trim().toLowerCase() || undefined,
    type: (type || undefined) as QuestionType | undefined,
    delimiter: format === 'csv' ? delimiter : undefined,
  };

  return (
    <section className="panel stack" aria-labelledby="export-title">
      <h2 id="export-title">Exportar</h2>
      <p className="muted">Baixa as questões ativas, com os filtros abaixo (todos opcionais).</p>
      <div className="filters">
        <div>
          <label htmlFor="exp-format">Formato</label>
          <select
            id="exp-format"
            value={format}
            onChange={(e) => setFormat(e.target.value as 'json' | 'csv')}
          >
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
          </select>
        </div>
        <div>
          <label htmlFor="exp-delim">Delimitador do CSV</label>
          <select
            id="exp-delim"
            value={delimiter}
            disabled={format !== 'csv'}
            onChange={(e) => setDelimiter(e.target.value as ',' | ';')}
          >
            <option value=",">Vírgula (,)</option>
            <option value=";">Ponto e vírgula (;) — Excel pt-BR</option>
          </select>
        </div>
        <div>
          <label htmlFor="exp-track">Trilha</label>
          <select
            id="exp-track"
            value={trackId}
            onChange={(e) => {
              setTrackId(e.target.value);
              setTopicId('');
            }}
          >
            <option value="">Todas</option>
            {tracks.data?.items.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="exp-topic">Tema</label>
          <select
            id="exp-topic"
            value={topicId}
            disabled={!trackId}
            onChange={(e) => setTopicId(e.target.value)}
          >
            <option value="">Todos</option>
            {rows.map((r) => (
              <option key={r.topic.id} value={r.topic.id}>
                {'— '.repeat(r.depth)}
                {r.topic.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="exp-tag">Tag</label>
          <input id="exp-tag" value={tag} maxLength={64} onChange={(e) => setTag(e.target.value)} />
        </div>
        <div>
          <label htmlFor="exp-type">Tipo</label>
          <select id="exp-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos</option>
            {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="actions">
        <a className="button primary" href={exportUrl(params)} download>
          Baixar {format.toUpperCase()}
        </a>
      </div>
    </section>
  );
}

export function QuestionsTransferPage() {
  const tracks = useLoad(listTracks, []);
  return (
    <div className="page stack">
      <div className="page-head">
        <h1>Importar e exportar questões</h1>
        <Link to="/questions" className="button">
          Voltar à lista
        </Link>
      </div>

      <ImportSection tracks={tracks} />
      <ExportSection tracks={tracks} />

      <section className="panel stack" id="formato" aria-labelledby="format-title">
        <h2 id="format-title">Formato dos arquivos</h2>
        <p>
          Exemplos mínimos: <a href="#exemplo-json">JSON</a> · <a href="#exemplo-csv">CSV</a>. O
          JSON usa <code>"version": 1</code>. A importação sempre cria questões novas; duplicatas
          viram apenas aviso. O tema é resolvido pelo <code>topicId</code> (se for da trilha) ou
          pelo <code>topic</code>: caminho <code>Pai &gt; Filho</code> ou nome único na trilha.
          Temas não são criados.
        </p>
        <CopyBlock id="exemplo-json" title="Exemplo mínimo de JSON" text={JSON_EXAMPLE} />
        <div className="stack">
          <p>
            CSV: UTF-8, com cabeçalho obrigatório (colunas em qualquer ordem), todos os campos entre
            aspas. Em <code>correct</code>: single/multiple usam índices começando em 1 separados por{' '}
            <code>;</code> (ex. <code>1;3</code>); true_false usa <code>true</code> ou{' '}
            <code>false</code>; dissertativa fica vazio. As opções não vazias começam em{' '}
            <code>option1</code>, sem buracos. Tags separadas por <code>;</code>. Colunas:
          </p>
          <p>
            {QUESTION_CSV_HEADER.map((c) => (
              <code key={c} className="col-name">
                {c}
              </code>
            ))}
          </p>
        </div>
        <CopyBlock id="exemplo-csv" title="Exemplo mínimo de CSV" text={CSV_EXAMPLE} />
        <p className="warning">
          Segurança do CSV: células que começam com <code>= + - @</code> (ou tab/retorno) ganham um
          apóstrofo <code>'</code> na frente ao exportar, para o Excel não executá-las como fórmula.
          Na importação o apóstrofo é removido de volta.
        </p>
      </section>
    </div>
  );
}
