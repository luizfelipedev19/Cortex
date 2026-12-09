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
