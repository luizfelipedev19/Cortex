import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { errorText } from './useLoad';

describe('errorText', () => {
  it('mantém a mensagem do CRUD e não mapeia códigos genéricos do Zod', () => {
    expect(errorText(new ApiError(400, 'invalid_options'))).toMatch(/tipo de questão/);
    expect(errorText(new ApiError(400, 'too_small'))).toBe('Dados inválidos. Revise os campos.');
    expect(errorText(new ApiError(400, 'file_too_large'))).toBe('Dados inválidos. Revise os campos.');
  });
});
