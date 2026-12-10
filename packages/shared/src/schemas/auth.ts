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

/** Versão vigente dos Termos de Uso e da Política de Privacidade. Mudou o texto? Mude a data: todos aceitam de novo. */
export const CURRENT_TERMS_VERSION = '2026-12-09';

export const registerBodySchema = z
  .object({
    email: emailSchema,
    displayName: displayNameSchema,
    password: newPasswordSchema,
    /** Aceite dos Termos de Uso e da Política de Privacidade (guardamos a data e a versão). */
    acceptTerms: z.literal(true),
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
  /** Frase curta do perfil (ex.: o que a pessoa está estudando); vazio apaga. */
  headline: z.string().trim().max(120).nullable().optional(),
  /** Trocar o e-mail exige a senha atual. */
  email: emailSchema.optional(),
  currentPassword: z.string().min(1).max(256).optional(),
});

/** Links enviados por e-mail: 32 bytes em base64url (43 caracteres). */
const tokenSchema = z.string().min(20).max(100).regex(/^[A-Za-z0-9_-]+$/);
export const verifyEmailBodySchema = z.object({ token: tokenSchema });
export const forgotPasswordBodySchema = z.object({ email: emailSchema });
export const resetPasswordBodySchema = z.object({ token: tokenSchema, password: newPasswordSchema });

export const deleteAccountBodySchema = z.object({ password: z.string().min(1).max(256) });

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  headline: z.string().nullable(),
  /** 0 = sem imagem; muda a cada troca (serve de cache-buster na URL). */
  avatarVersion: z.number().int(),
  bannerVersion: z.number().int(),
  /** O e-mail foi confirmado pelo link enviado a ele. */
  emailVerified: z.boolean(),
  /** Aceitou a versão vigente dos Termos e da Política de Privacidade? */
  termsAccepted: z.boolean(),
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
