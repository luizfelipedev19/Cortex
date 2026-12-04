export const EXAM_GRACE_MS = 3000;
export const EXAM_MAX_QUESTIONS = 200;
export const EXAM_MAX_TIME_S = 21_600;

export type ExamStatus = 'in_progress' | 'paused' | 'finished' | 'abandoned';

export interface ExamClockInput {
  status: ExamStatus;
  elapsedMs: number;
  resumedAt: Date | null;
  timeLimitS: number | null;
}

/** Única regra de tempo: decide se a resposta é aceita e se o exame expira. */
export function examClock(
  s: ExamClockInput,
  now: Date,
): { elapsedMs: number; remainingMs: number | null; expired: boolean } {
  const running = s.status === 'in_progress' && s.resumedAt !== null;
  const elapsedMs = s.elapsedMs + (running ? Math.max(0, now.getTime() - s.resumedAt!.getTime()) : 0);
  if (s.timeLimitS == null) return { elapsedMs, remainingMs: null, expired: false };
  const limitMs = s.timeLimitS * 1000;
  const terminal = s.status === 'finished' || s.status === 'abandoned';
  return {
    elapsedMs,
    remainingMs: Math.max(0, limitMs - elapsedMs),
    expired: !terminal && elapsedMs >= limitMs + EXAM_GRACE_MS,
  };
}
