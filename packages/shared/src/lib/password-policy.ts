export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export type PasswordProblem = 'too_short' | 'too_long' | 'too_common' | 'repetitive' | 'contains_email';

/** Senhas comuns demais para aceitar mesmo com o tamanho mínimo (comparação sem diferenciar caixa). */
const COMMON = new Set([
  '1234567890', '12345678910', '0123456789', 'qwertyuiop', 'asdfghjkl', 'password12', 'password123',
  'passw0rd123', 'senha12345', 'senha123456', 'minhasenha', 'minhasenha1', 'abcdefghij', 'abc1234567',
  'iloveyou12', 'letmein123', 'welcome123', 'admin12345', 'cortex1234', 'cortex12345', 'estudar123',
  'brasil1234', 'mudar12345', 'trocar1234', 'qwerty1234', 'qwerty12345', '1q2w3e4r5t', '1qaz2wsx3e',
]);

/**
 * Regras de senha para contas: comprimento (o que mais importa), sem sequências óbvias e sem
 * repetir o e-mail. Não exige símbolos nem maiúsculas: exigências de composição pioram a escolha
 * de senhas sem aumentar a segurança de forma relevante.
 */
export function checkPassword(password: string, email?: string): PasswordProblem | null {
  if (password.length < PASSWORD_MIN) return 'too_short';
  if (password.length > PASSWORD_MAX) return 'too_long';
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'too_common';
  if (new Set(lower).size <= 2) return 'repetitive';
  if (email) {
    const local = email.trim().toLowerCase().split('@')[0] ?? '';
    if (local.length >= 4 && lower.includes(local)) return 'contains_email';
  }
  return null;
}

export const PASSWORD_PROBLEM_MESSAGES: Record<PasswordProblem, string> = {
  too_short: `Use ao menos ${PASSWORD_MIN} caracteres.`,
  too_long: `Use no máximo ${PASSWORD_MAX} caracteres.`,
  too_common: 'Essa senha é muito comum. Escolha outra, de preferência uma frase longa.',
  repetitive: 'A senha tem caracteres repetidos demais.',
  contains_email: 'A senha não pode conter o seu e-mail.',
};
