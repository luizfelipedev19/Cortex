import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { authErrorText, passwordHelp } from './authForm';

describe('passwordHelp', () => {
  it('sem texto: nenhuma ajuda ainda', () => {
    expect(passwordHelp('', 'a@b.co')).toBeNull();
  });

  it('explica o problema e some quando a senha é boa', () => {
    expect(passwordHelp('curta', 'a@b.co')).toMatch(/10 caracteres/);
    expect(passwordHelp('password123', 'a@b.co')).toMatch(/comum/);
    expect(passwordHelp('fulano.silva-2026', 'fulano.silva@b.co')).toMatch(/e-mail/);
    expect(passwordHelp('uma frase longa e segura', 'a@b.co')).toBeNull();
  });
});

describe('authErrorText', () => {
  it('traduz os códigos conhecidos', () => {
    expect(authErrorText(new ApiError(409, 'email_taken'), 'x')).toMatch(/já tem uma conta/);
    expect(authErrorText(new ApiError(403, 'invalid_password'), 'x')).toMatch(/atual incorreta/);
    expect(authErrorText(new ApiError(429, 'too_many_attempts'), 'x')).toMatch(/15 minutos/);
  });

  it('429 genérico, 400 e desconhecidos', () => {
    expect(authErrorText(new ApiError(429, 'rate_limited'), 'x')).toMatch(/Muitas tentativas/);
    expect(authErrorText(new ApiError(400, 'validation'), 'x')).toMatch(/Confira/);
    expect(authErrorText(new ApiError(500, 'internal_error'), 'Falhou')).toBe('Falhou');
    expect(authErrorText(new Error('rede'), 'Falhou')).toBe('Falhou');
  });
});
