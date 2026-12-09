import type { ReactNode } from 'react';
import { Mascot } from './Mascot';
import type { MascotMood } from './Mascot';

interface Props {
  title: string;
  children?: ReactNode;
  /** Botões ou links de ação (um primário, no máximo um secundário). */
  actions?: ReactNode;
  mood?: MascotMood;
}

/** Estado vazio com mascote: diz o que fazer agora, em vez de só "nada encontrado". */
export function EmptyState({ title, children, actions, mood = 'happy' }: Props) {
  return (
    <div className="empty-state">
      <Mascot mood={mood} size={104} />
      <div className="empty-body">
        <h2>{title}</h2>
        {children && <p className="muted">{children}</p>}
        {actions && <div className="actions">{actions}</div>}
      </div>
    </div>
  );
}
