import { ApiError } from './client';

/** Envia a imagem crua e devolve a URL para usar no Markdown. */
export async function uploadNoteImage(blob: Blob): Promise<string> {
  let res: Response;
  try {
    res = await fetch('/api/v1/note-images', {
      method: 'POST',
      body: blob,
      headers: { 'Content-Type': blob.type },
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'network_error');
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : 'unknown_error';
    throw new ApiError(res.status, code);
  }
  if (data && typeof data === 'object' && 'url' in data && typeof data.url === 'string') return data.url;
  throw new ApiError(res.status, 'unknown_error');
}
