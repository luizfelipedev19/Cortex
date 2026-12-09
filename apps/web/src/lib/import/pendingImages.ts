const MARKER = /!\[([^\]]*)\]\(pending-image:(\d+)\)/g;

export function usesPendingImages(md: string): boolean {
  return md.includes('pending-image:');
}

/**
 * Troca os marcadores `![](pending-image:N)` pela URL enviada. Cada imagem sobe uma vez só (cache em `done`);
 * as que não puderem ser lidas ou enviadas somem do texto e entram na contagem de `skipped`.
 */
export async function resolvePendingImages(
  md: string,
  images: Map<string, Blob>,
  upload: (blob: Blob) => Promise<string>,
  done: Map<string, string | null>,
): Promise<{ md: string; skipped: number }> {
  const ids = new Set([...md.matchAll(MARKER)].map((m) => m[2]!));
  let skipped = 0;
  for (const id of ids) {
    if (done.has(id)) continue;
    const blob = images.get(id);
    try {
      if (!blob) throw new Error('imagem ausente');
      done.set(id, await upload(blob));
    } catch {
      done.set(id, null);
    }
  }
  const out = md.replace(MARKER, (_m, alt: string, id: string) => {
    const url = done.get(id);
    if (!url) {
      skipped++;
      return '';
    }
    return `![${alt || 'imagem'}](${url})`;
  });
  return { md: out, skipped };
}
