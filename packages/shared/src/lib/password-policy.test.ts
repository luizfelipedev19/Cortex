import { describe, expect, it } from 'vitest';
import { PASSWORD_MAX, checkPassword } from './password-policy.js';

describe('checkPassword', () => {
  it('aceita uma frase longa sem símbolos', () => {
    expect(checkPassword('o rato roeu a roupa do rei')).toBeNull();
  });

  it('exige o tamanho mínimo', () => {
    expect(checkPassword('curta1!')).toBe('too_short');
    expect(checkPassword('123456789')).toBe('too_short');
    expect(checkPassword('a1b2c3d4e5')).toBeNull();
  });

  it('limita o tamanho máximo', () => {
    expect(checkPassword('a1'.repeat(PASSWORD_MAX))).toBe('too_long');
  });

  it('recusa senhas comuns, sem diferenciar caixa', () => {
    expect(checkPassword('Password123')).toBe('too_common');
    expect(checkPassword('QWERTYUIOP')).toBe('too_common');
  });

  it('recusa senhas com 1 ou 2 caracteres distintos', () => {
    expect(checkPassword('aaaaaaaaaaaa')).toBe('repetitive');
    expect(checkPassword('ababababab')).toBe('repetitive');
  });

  it('recusa senha que contém a parte local do e-mail', () => {
    expect(checkPassword('luizfelipe2026', 'luizfelipe@exemplo.com')).toBe('contains_email');
    expect(checkPassword('frase longa segura', 'luizfelipe@exemplo.com')).toBeNull();
  });

  it('ignora parte local curta demais para ser relevante', () => {
    expect(checkPassword('abc minha frase', 'abc@x.com')).toBeNull();
  });
});
