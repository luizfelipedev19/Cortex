import type { ChangePasswordBody, PublicUser, RegisterBody, UpdateProfileBody } from '@cortex/shared';
import { authUserResponseSchema } from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1/auth';

export const registerAccount = (body: RegisterBody) => apiFetch<unknown>(`${base}/register`, json('POST', body));

export async function updateProfile(body: UpdateProfileBody): Promise<PublicUser> {
  return authUserResponseSchema.parse(await apiFetch<unknown>(`${base}/me`, json('PATCH', body))).user;
}

export const changePassword = (body: ChangePasswordBody) => apiFetch<void>(`${base}/password`, json('POST', body));

export const deleteAccount = (password: string) => apiFetch<void>(`${base}/me/delete`, json('POST', { password }));

export const acceptTerms = () => apiFetch<void>(`${base}/accept-terms`, { method: 'POST' });
export const verifyEmail = (token: string) => apiFetch<void>(`${base}/verify-email`, json('POST', { token }));
export const resendVerification = () => apiFetch<void>(`${base}/resend-verification`, { method: 'POST' });
export const forgotPassword = (email: string) => apiFetch<void>(`${base}/forgot-password`, json('POST', { email }));
export const resetPassword = (token: string, password: string) =>
  apiFetch<void>(`${base}/reset-password`, json('POST', { token, password }));
