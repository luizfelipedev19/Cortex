export type QuestionKind = 'single' | 'multiple' | 'true_false' | 'essay';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

/** Devolve o código do erro ('invalid_options') ou null se as opções são válidas para o tipo. */
export function validateChoiceOptions(type: QuestionKind, options: { isCorrect: boolean }[]): string | null {
  const n = options.length;
  let correct = 0;
  for (const o of options) if (o.isCorrect) correct++;
  switch (type) {
    case 'single':
      return n >= MIN_OPTIONS && n <= MAX_OPTIONS && correct === 1 ? null : 'invalid_options';
    case 'multiple':
      return n >= MIN_OPTIONS && n <= MAX_OPTIONS && correct >= 2 && correct <= n - 1 ? null : 'invalid_options';
    case 'true_false':
      return n === 2 && correct === 1 ? null : 'invalid_options';
    case 'essay':
      return n === 0 ? null : 'invalid_options';
  }
}

/** Tudo ou nada: igualdade de conjuntos. Duplicatas não contam; vazio nunca acerta. */
export function gradeChoice(correctIds: string[], selectedIds: string[]): boolean {
  const correct = new Set(correctIds);
  const selected = new Set(selectedIds);
  if (correct.size === 0 || selected.size === 0 || correct.size !== selected.size) return false;
  for (const id of selected) if (!correct.has(id)) return false;
  return true;
}

/** Quantas opções o aluno pode marcar: só para 'multiple' (nº de corretas); null nos demais. */
export function selectCountOf(type: QuestionKind, options: { isCorrect: boolean }[]): number | null {
  if (type !== 'multiple') return null;
  let correct = 0;
  for (const o of options) if (o.isCorrect) correct++;
  return correct;
}
