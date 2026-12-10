import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { acceptTerms } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { LEGAL } from '../lib/legalContent';

/**
 * Quem ainda não aceitou a versão vigente dos Termos e da Política (conta antiga ou texto atualizado)
 * vê este aviso ao entrar. Sem aceitar, pode sair da conta (e baixar/excluir os dados em Configurações).
 */
export function TermsGate() {
  const { user, setUser, logout } = useAuth();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needs = Boolean(user && !user.termsAccepted);

  useEffect(() => {
    const d = ref.current;
    if (needs && d && !d.open) d.showModal();
  }, [needs]);

  if (!user || !needs) return null;

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await acceptTerms();
      setUser({ ...user!, termsAccepted: true });
    } catch {
      setError('Não foi possível registrar o aceite. Tente novamente.');
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="terms-gate-title"
      // Sem Esc: o aceite (ou sair) é uma escolha explícita.
      onCancel={(e) => e.preventDefault()}
    >
      <div className="stack">
        <h2 id="terms-gate-title">Atualizamos nossos termos</h2>
        <p>
          Para continuar usando o {LEGAL.product}, leia e aceite os <Link to="/termos" target="_blank">Termos de Uso</Link> e a{' '}
          <Link to="/privacidade" target="_blank">Política de Privacidade</Link> (versão de {LEGAL.updatedLabel}). Resumimos o que importa: seus
          dados são seus, você pode baixá-los ou excluí-los quando quiser, e não vendemos suas informações.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void accept()}>
            {busy ? 'Salvando…' : 'Li e aceito'}
          </button>
          <button type="button" disabled={busy} onClick={() => void logout()}>
            Sair
          </button>
        </div>
      </div>
    </dialog>
  );
}
