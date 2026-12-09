import { z } from 'zod';
import { PASSWORD_MAX, checkPassword } from '../lib/password-policy.js';

/** E-mail normalizado: sem espaços e em minúsculas (assim "Ana@X.com" e "ana@x.com" são a mesma conta). */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const displayNameSchema = z.string().trim().min(1).max(80);

/** Senha nova de uma conta; as regras vivem em `checkPassword` (o front usa a mesma função). */
export const newPasswordSchema = z.string().min(1).max(PASSWORD_MAX);

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});

export const registerBodySchema = z
  .object({
    email: emailSchema,
    displayName: displayNameSchema,
    password: newPasswordSchema,
  })
  .superRefine((v, ctx) => {
    const problem = checkPassword(v.password, v.email);
    if (problem) ctx.addIssue({ code: 'custom', path: ['password'], message: problem });
  });

export const changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: newPasswordSchema,
  })
  .superRefine((v, ctx) => {
    const problem = checkPassword(v.newPassword);
    if (problem) ctx.addIssue({ code: 'custom', path: ['newPassword'], message: problem });
  });

export const updateProfileBodySchema = z.object({
  displayName: displayNameSchema.optional(),
  /** Trocar o e-mail exige a senha atual. */
  email: emailSchema.optional(),
  currentPassword: z.string().min(1).max(256).optional(),
});

export const deleteAccountBodySchema = z.object({ password: z.string().min(1).max(256) });

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
});

export const authUserResponseSchema = z.object({ user: publicUserSchema });

export const errorResponseSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
});

export type LoginBody = z.infer<typeof loginBodySchema>;
export type RegisterBody = z.infer<typeof registerBodySchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthUserResponse = z.infer<typeof authUserResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
