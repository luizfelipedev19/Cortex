import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createFolder } from '../api/folders';
import { createNote } from '../api/notes';
import { FolderSelect } from '../components/FolderSelect';
import { LazyMarkdown } from '../components/MarkdownLazy';
import { errorText } from '../hooks/useLoad';
import { uploadNoteImage } from '../api/noteImages';
import { prepareNoteImage } from '../lib/noteImage';
import { ACCEPTED, baseName, convertFile } from '../lib/import/convert';
import { resolvePendingImages, usesPendingImages } from '../lib/import/pendingImages';

const MAX_BODY = 500_000;

interface Item {
  title: string;
  bodyMd: string;
  selected: boolean;
}

interface Imported {
  fileName: string;
  items: Item[];
  error?: string;
}

export function DocsImportPage() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<Imported[]>([]);
  const [reading, setReading] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [folderPerFile, setFolderPerFile] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Imagens do Word ficam aqui até salvar; só então sobem (desistir não deixa nada no servidor).
  const images = useRef(new Map<string, Blob>());

  async function onPick(list: FileList | null) {
    if (!list?.length) return;
    setReading(true);
    setError(null);
    images.current = new Map();
    const out: Imported[] = [];
    for (const file of [...list]) {
      try {
        const chapters = await convertFile(file, images.current);
        out.push({
          fileName: file.name,
          items: chapters.map((c) => ({ ...c, selected: c.bodyMd.length <= MAX_BODY })),
        });
      } catch (err) {
        out.push({ fileName: file.name, items: [], error: err instanceof Error ? err.message : 'Falha ao ler.' });
      }
    }
    setFiles(out);
    setReading(false);
  }

  const patchItem = (fi: number, ii: number, patch: Partial<Item>) =>
    setFiles((prev) =>
      prev.map((f, i) =>
        i === fi ? { ...f, items: f.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) } : f,
      ),
    );

  const total = files.reduce((n, f) => n + f.items.filter((i) => i.selected && i.title.trim()).length, 0);

  async function save() {
    setError(null);
    let done = 0;
    let firstId: string | null = null;
    const uploaded = new Map<string, string | null>();
    try {
      for (const f of files) {
        const chosen = f.items.filter((i) => i.selected && i.title.trim());
        if (chosen.length === 0) continue;
        let folderId = targetId;
        if (folderPerFile) {
          folderId = (await createFolder({ name: baseName(f.fileName).slice(0, 120), parentId: targetId })).id;
        }
        for (const [pos, item] of chosen.entries()) {
          setProgress(`Salvando ${done + 1} de ${total}…`);
          let bodyMd = item.bodyMd;
          if (usesPendingImages(bodyMd)) {
            const r = await resolvePendingImages(
              bodyMd,
              images.current,
              async (b) => uploadNoteImage(await prepareNoteImage(b)),
              uploaded,
            );
            bodyMd = r.md;
          }
          const note = await createNote({
            title: item.title.trim().slice(0, 200),
            bodyMd,
            folderId,
            position: pos,
            topicIds: [],
            tags: [],
          });
          firstId ??= note.id;
          done++;
        }
      }
      void navigate(firstId ? `/docs/${firstId}` : '/docs');
    } catch (err) {
      setError(`${errorText(err)} ${done} de ${total} páginas já foram salvas.`);
      setProgress(null);
    }
  }

  const busy = reading || progress !== null;

  return (
    <div className="page stack">
      <h1>Importar documentos</h1>
      <p className="muted">
        Word (.docx), PDF, Markdown ou texto. Cada título de nível 1 vira uma página. Imagens ainda não
        são importadas. Em PDFs a formatação é reconstruída por aproximação: revise antes de salvar.
      </p>

      <label htmlFor="import-files">Arquivos</label>
      <input
        id="import-files"
        type="file"
        accept={ACCEPTED}
        multiple
        disabled={busy}
        onChange={(e) => void onPick(e.target.files)}
      />
      {reading && (
        <p className="status" role="status">
          Lendo e convertendo…
        </p>
      )}

      {files.length > 0 && (
        <>
          <FolderSelect
            id="import-target"
            label="Importar para"
            value={targetId}
            onChange={setTargetId}
            rootLabel="Raiz da documentação"
          />
          <label className="check">
            <input
              type="checkbox"
              checked={folderPerFile}
              onChange={(e) => setFolderPerFile(e.target.checked)}
            />
            Criar uma pasta para cada arquivo
          </label>

          {files.map((f, fi) => (
            <section key={fi} className="panel stack" aria-label={f.fileName}>
              <h2>{f.fileName}</h2>
              {f.error && (
                <p className="error" role="alert">
                  {f.error}
                </p>
              )}
              {f.items.map((it, ii) => {
                const tooLong = it.bodyMd.length > MAX_BODY;
                return (
                  <div key={ii} className="import-item">
                    <input
                      type="checkbox"
                      aria-label={`Importar “${it.title}”`}
                      checked={it.selected}
                      disabled={tooLong}
                      onChange={(e) => patchItem(fi, ii, { selected: e.target.checked })}
                    />
                    <input
                      aria-label="Título da página"
                      value={it.title}
                      maxLength={200}
                      onChange={(e) => patchItem(fi, ii, { title: e.target.value })}
                    />
                    <span className="muted">
                      {tooLong ? 'grande demais (máx. 500 mil caracteres)' : `${it.bodyMd.length.toLocaleString('pt-BR')} caracteres`}
                    </span>
                    <details className="import-preview">
                      <summary>Pré-visualizar</summary>
                      <div className="panel">
                        {it.bodyMd.trim() ? (
                          <LazyMarkdown source={it.bodyMd.slice(0, 20_000)} />
                        ) : (
                          <p className="muted">Sem conteúdo.</p>
                        )}
                      </div>
                    </details>
                  </div>
                );
              })}
            </section>
          ))}

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {progress && (
            <p className="status" role="status">
              {progress}
            </p>
          )}
          <div className="actions">
            <button type="button" className="primary" disabled={busy || total === 0} onClick={() => void save()}>
              {total === 1 ? 'Importar 1 página' : `Importar ${total} páginas`}
            </button>
            <Link to="/docs" className="button">
              Cancelar
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
