import { ApiError } from '../api/client';
import { PASSWORD_PROBLEM_MESSAGES, checkPassword } from '@cortex/shared';

/** Texto de ajuda para a senha em construção: vazio enquanto está tudo certo. */
export function passwordHelp(password: string, email: string): string | null {
  if (password.length === 0) return null;
  const problem = checkPassword(password, email);
  return problem ? PASSWORD_PROBLEM_MESSAGES[problem] : null;
}

const MESSAGES: Record<string, string> = {
  email_taken: 'Este e-mail já tem uma conta. Entre com ela ou use outro e-mail.',
  invalid_credentials: 'E-mail ou senha inválidos.',
  invalid_password: 'Senha atual incorreta.',
  too_many_attempts: 'Muitas tentativas para esta conta. Aguarde cerca de 15 minutos e tente de novo.',
};

/** Mensagem legível para um erro das telas de conta. `fallback` cobre o que não for específico. */
export function authErrorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const known = MESSAGES[err.error];
    if (known) return known;
    if (err.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
    if (err.status === 400) return 'Confira os campos: algum dado é inválido.';
  }
  return fallback;
}
