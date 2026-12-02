import type { Difficulty, QuestionType } from '@cortex/shared';

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  single: 'Múltipla escolha (uma correta)',
  multiple: 'Múltipla escolha (várias corretas)',
  true_false: 'Verdadeiro ou falso',
  essay: 'Dissertativa',
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Fácil',
  medium: 'Média',
  hard: 'Difícil',
};
