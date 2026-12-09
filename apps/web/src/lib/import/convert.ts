import { splitChapters } from './splitChapters';
import type { Chapter } from './splitChapters';

export const ACCEPTED = '.docx,.pdf,.md,.markdown,.txt';

/** Nome do arquivo sem extensão, usado como título quando o documento não tem `# Título`. */
export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim() || 'Documento importado';
}

/** Prefixo dos marcadores de imagem do Word; viram URLs reais só ao salvar (ver `uploadPendingImages`). */
export const PENDING_IMAGE = 'pending-image:';

async function docxToMarkdown(file: File, images?: Map<string, Blob>): Promise<string> {
  // Bibliotecas pesadas só carregam quando o usuário importa algo.
  const [{ default: mammoth }, { default: TurndownService }, { gfm }] = await Promise.all([
    import('mammoth/mammoth.browser'),
    import('turndown'),
    import('turndown-plugin-gfm'),
  ]);
  const { value: html } = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    // Sem `images`, as imagens são descartadas. Com ele, ficam na memória até a pessoa confirmar o salvamento.
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        if (!images) return { src: '' };
        const id = String(images.size + 1);
        images.set(id, new Blob([await image.readAsArrayBuffer()], { type: image.contentType }));
        return { src: `${PENDING_IMAGE}${id}` };
      }),
    },
  );
  const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  td.use(gfm);
  if (!images) {
    td.addRule('semImagens', { filter: 'img', replacement: () => '' });
    return td.turndown(html.replace(/<img[^>]*>/g, ''));
  }
  return td.turndown(html);
}

async function pdfToMd(file: File): Promise<string> {
  const [pdfjs, { default: workerUrl }, { pdfToMarkdown }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    import('./pdfToMarkdown'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(
        content.items.flatMap((it) =>
          'str' in it
            ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number, w: it.width, h: it.height }]
            : [],
        ),
      );
    }
    return pdfToMarkdown(pages);
  } finally {
    void task.destroy();
  }
}

export type ImportKind = 'docx' | 'pdf' | 'text';

export function kindOf(fileName: string): ImportKind | null {
  const ext = /\.([^.]+)$/.exec(fileName.toLowerCase())?.[1];
  if (ext === 'docx') return 'docx';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') return 'text';
  return null;
}

/** Converte o arquivo em capítulos (um por título de nível 1). Lança Error com mensagem legível. */
export async function convertFile(file: File, images?: Map<string, Blob>): Promise<Chapter[]> {
  const kind = kindOf(file.name);
  if (!kind) throw new Error('Formato não suportado. Use .docx, .pdf, .md ou .txt.');
  if (file.size > 30 * 1024 * 1024) throw new Error('Arquivo grande demais (máximo de 30 MB).');
  let markdown: string;
  try {
    markdown = kind === 'docx' ? await docxToMarkdown(file, images) : kind === 'pdf' ? await pdfToMd(file) : await file.text();
  } catch (err) {
    console.error('Falha ao converter', file.name, err instanceof Error ? `${err.name}: ${err.message}` : err);
    throw new Error('Não foi possível ler o arquivo. Ele pode estar corrompido ou protegido por senha.');
  }
  if (!markdown.trim()) {
    throw new Error(
      kind === 'pdf'
        ? 'Nenhum texto encontrado. PDFs escaneados (imagem) ainda não são suportados.'
        : 'O arquivo não tem conteúdo de texto.',
    );
  }
  return splitChapters(markdown, baseName(file.name));
}
