export interface CropInput {
  srcW: number;
  srcH: number;
  dstW: number;
  dstH: number;
  /** 1 = a imagem apenas cobre o quadro; maior aproxima. */
  zoom: number;
  /** Posição do recorte, de 0 (início) a 1 (fim), em cada eixo. */
  x: number;
  y: number;
}

/** Retângulo da imagem original que vai para o quadro final ("cover" com zoom e posição). */
export function coverRect({ srcW, srcH, dstW, dstH, zoom, x, y }: CropInput) {
  const z = Math.max(1, zoom);
  const scale = Math.max(dstW / srcW, dstH / srcH) * z;
  const sw = dstW / scale;
  const sh = dstH / scale;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return { sx: (srcW - sw) * clamp(x), sy: (srcH - sh) * clamp(y), sw, sh };
}

/** Formatos aceitos no envio. O servidor só guarda JPEG, PNG e WebP (a imagem é reencodada aqui em WebP). */
export const ACCEPTED_IMAGES = 'image/jpeg,image/png,image/webp,image/gif,image/avif';
export const MAX_INPUT_BYTES = 12 * 1024 * 1024;

export type ImageKind = 'avatar' | 'banner';
export const IMAGE_SPECS: Record<ImageKind, { w: number; h: number; label: string }> = {
  avatar: { w: 320, h: 320, label: 'Foto de perfil' },
  banner: { w: 1200, h: 300, label: 'Banner' },
};

/** Desenha o recorte num canvas do tamanho final. */
export function drawCrop(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  kind: ImageKind,
  zoom: number,
  x: number,
  y: number,
): void {
  const { w, h } = IMAGE_SPECS[kind];
  const r = coverRect({ srcW: img.width, srcH: img.height, dstW: w, dstH: h, zoom, x, y });
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
}
