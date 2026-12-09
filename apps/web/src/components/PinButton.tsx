import { useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { updateNote } from '../api/notes';

interface Props {
  noteId: string;
  pinned: boolean;
  onChange?: (pinned: boolean) => void;
}

/** Fixa a nota para aparecer na Início; fixar não conta como editar. */
export function PinButton({ noteId, pinned: initial, onChange }: Props) {
  const [pinned, setPinned] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    try {
      const n = await updateNote(noteId, { pinned: !pinned });
      setPinned(n.pinned);
      onChange?.(n.pinned);
    } catch {
      /* mantém o estado anterior; o botão volta a ficar disponível */
    } finally {
      setBusy(false);
    }
  }
  const Icon = pinned ? PinOff : Pin;
  return (
    <button type="button" disabled={busy} aria-pressed={pinned} onClick={() => void toggle()}>
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> {pinned ? 'Desafixar' : 'Fixar na Início'}
    </button>
  );
}
