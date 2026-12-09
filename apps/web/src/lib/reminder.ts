export interface ReminderInput {
  enabled: boolean;
  /** HH:MM, no relógio local do navegador. */
  time: string;
  now: Date;
  studiedMs: number;
  pendingCards: number;
  pendingPlanTasks: number;
  /** Dia (AAAA-MM-DD) em que o usuário dispensou o aviso, se houver. */
  dismissedDay: string | null;
  today: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutos desde 00:00 de um "HH:MM"; null se o formato for inválido. */
export function minutesOf(time: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Hora de lembrar? Só depois do horário combinado, só se ainda houver algo a fazer hoje
 * (nada estudado, cards pendentes ou tarefas do cronograma) e se o aviso não foi dispensado hoje.
 */
export function shouldRemind(i: ReminderInput): boolean {
  if (!i.enabled || i.dismissedDay === i.today) return false;
  const at = minutesOf(i.time);
  if (at === null) return false;
  if (i.now.getHours() * 60 + i.now.getMinutes() < at) return false;
  return i.studiedMs === 0 || i.pendingCards > 0 || i.pendingPlanTasks > 0;
}

export function reminderMessage(i: Pick<ReminderInput, 'studiedMs' | 'pendingCards' | 'pendingPlanTasks'>): string {
  const parts: string[] = [];
  if (i.pendingCards > 0) parts.push(`${i.pendingCards} ${i.pendingCards === 1 ? 'card' : 'cards'} para revisar`);
  if (i.pendingPlanTasks > 0) {
    parts.push(`${i.pendingPlanTasks} ${i.pendingPlanTasks === 1 ? 'tarefa' : 'tarefas'} do cronograma`);
  }
  if (parts.length === 0) return 'Você ainda não estudou hoje. Que tal começar com 15 minutos?';
  return `Hoje ainda falta: ${parts.join(' e ')}.`;
}

export const localTimeKey = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
