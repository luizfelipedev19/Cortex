import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Download, Share, SquarePlus } from 'lucide-react';
import { installState, promptInstall, subscribeInstall } from '../lib/pwa';

/** Botão "Instalar app" da barra lateral: só aparece quando dá para instalar e o app ainda não está instalado. */
export function InstallApp() {
  const state = useSyncExternalStore(subscribeInstall, installState, () => 'hidden' as const);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);

  if (state === 'hidden') return null;

  return (
    <>
      <button
        type="button"
        className="side-item"
        data-label="Instalar app"
        onClick={() => (state === 'prompt' ? void promptInstall() : setOpen(true))}
      >
        <Download size={20} strokeWidth={1.75} aria-hidden="true" />
        <span className="side-label">Instalar app</span>
      </button>
      {open && (
        <dialog ref={dialog} className="dialog" onClose={() => setOpen(false)} aria-labelledby="ios-install-title">
          <div className="stack">
            <h2 id="ios-install-title">Instalar no iPhone ou iPad</h2>
            <ol className="install-steps">
              <li>
                Toque em <Share size={16} aria-hidden="true" /> <strong>Compartilhar</strong>, na barra do Safari.
              </li>
              <li>
                Escolha <SquarePlus size={16} aria-hidden="true" /> <strong>Adicionar à Tela de Início</strong>.
              </li>
              <li>
                Toque em <strong>Adicionar</strong>. O Cortexo aparece como um app.
              </li>
            </ol>
            <p className="muted">Precisa estar aberto no Safari para a opção aparecer.</p>
            <div className="actions">
              <button type="button" className="primary" onClick={() => dialog.current?.close()}>
                Entendi
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
