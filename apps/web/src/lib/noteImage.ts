const MAX_SIDE = 1600;

/** Medidas finais: mantém a proporção e nunca amplia. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

const ERRORS: Record<string, string> = {
  unsupported_image_type: 'Use uma imagem JPEG, PNG ou WebP.',
  image_too_large: 'A imagem ficou grande demais, mesmo reduzida.',
  image_quota_exceeded: 'Você atingiu o limite de imagens nas notas.',
  invalid_image: 'Não foi possível ler essa imagem.',
  network_error: 'Sem conexão. Tente de novo.',
};
export const noteImageError = (code: string): string => ERRORS[code] ?? 'Não foi possível enviar a imagem.';

/** Reduz e reencoda em WebP no navegador (createImageBitmap: a CSP do site não aceita blob: em <img>). */
export async function prepareNoteImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const { w, h } = fitWithin(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/webp', 0.85),
  );
}
