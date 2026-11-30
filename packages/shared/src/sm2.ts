export const RATING = { again: 1, hard: 3, good: 4, easy: 5 } as const;
export type Rating = 1 | 3 | 4 | 5;

export interface Sm2State {
  ease: number;
  intervalDays: number;
  repetitions: number;
}
export interface Sm2Result extends Sm2State {
  nextReview: Date;
}

export const SM2_INITIAL: Readonly<Sm2State> = Object.freeze({
  ease: 2.5,
  intervalDays: 0,
  repetitions: 0,
});

const MIN_EASE = 1.3;
const DAY_MS = 86_400_000;

export function sm2(state: Sm2State, q: Rating, now: Date): Sm2Result {
  if (q !== 1 && q !== 3 && q !== 4 && q !== 5) {
    throw new RangeError(`Rating inválido: ${String(q)} (esperado 1, 3, 4 ou 5)`);
  }

  // Arredonda a 2 casas para não acumular deriva de ponto flutuante.
  const delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  const ease = Math.max(MIN_EASE, Math.round((state.ease + delta) * 100) / 100);

  let repetitions: number;
  let intervalDays: number;
  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions = state.repetitions + 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 6;
    // Usa o ease anterior à atualização (convenção fixada no ADR 0001).
    else intervalDays = Math.round(state.intervalDays * state.ease);
  }

  return {
    ease,
    intervalDays,
    repetitions,
    nextReview: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}
