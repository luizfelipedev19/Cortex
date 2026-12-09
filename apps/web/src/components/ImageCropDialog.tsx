import { useEffect, useRef, useState } from 'react';
import { uploadImage } from '../api/profile';
import { authErrorText } from '../lib/authForm';
import { IMAGE_SPECS, MAX_INPUT_BYTES, drawCrop } from '../lib/imageCrop';
import type { ImageKind } from '../lib/imageCrop';

interface Props {
  kind: ImageKind;
  file: File;
  onDone: () => void;
  onClose: () => void;
}

/** Recorte da foto/banner: zoom e posição, com pré-visualização do resultado final. */
export function ImageCropDialog({ kind, file, onDone, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(0.5);
  const [y, setY] = useState(0.5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spec = IMAGE_SPECS[kind];

  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    if (file.size > MAX_INPUT_BYTES) {
      setError('Esse arquivo é grande demais (máximo de 12 MB).');
      return;
    }
    // createImageBitmap (e não <img src="blob:">): a política de segurança do site não permite blob:.
    createImageBitmap(file).then(
      (b) => {
        if (alive) setBitmap(b);
      },
      () => alive && setError('Não foi possível ler essa imagem. Use JPEG, PNG ou WebP.'),
    );
    return () => {
      alive = false;
    };
  }, [file]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx && bitmap) drawCrop(ctx, bitmap, kind, zoom, x, y);
  }, [bitmap, kind, zoom, x, y]);

  async function save() {
    const c = canvas.current;
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/webp', 0.86),
      );
      // Navegadores sem WebP devolvem PNG: o servidor aceita os dois.
      await uploadImage(kind, blob);
      onDone();
      ref.current?.close();
    } catch (err) {
      setError(authErrorText(err, 'Não foi possível salvar a imagem. Tente novamente.'));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog crop-dialog" onClose={onClose} aria-labelledby="crop-title">
      <div className="stack">
        <h2 id="crop-title">{spec.label}</h2>
        <div className={`crop-preview crop-${kind}`}>
          <canvas ref={canvas} width={spec.w} height={spec.h} aria-label="Pré-visualização do recorte" />
        </div>
        <label htmlFor="crop-zoom">Zoom</label>
        <input id="crop-zoom" type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        <label htmlFor="crop-x">Posição horizontal</label>
        <input id="crop-x" type="range" min={0} max={1} step={0.01} value={x} onChange={(e) => setX(Number(e.target.value))} />
        <label htmlFor="crop-y">Posição vertical</label>
        <input id="crop-y" type="range" min={0} max={1} step={0.01} value={y} onChange={(e) => setY(Number(e.target.value))} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="primary" disabled={!bitmap || busy} onClick={() => void save()}>
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
          <button type="button" onClick={() => ref.current?.close()}>
            Cancelar
          </button>
        </div>
      </div>
    </dialog>
  );
}
