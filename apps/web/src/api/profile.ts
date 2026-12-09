import type { ProfileStats } from '@cortex/shared';
import { ApiError, apiFetch } from './client';

const base = '/api/v1/profile';

export type ImageKind = 'avatar' | 'banner';

/** URL da imagem; `version` (da conta) invalida o cache do navegador a cada troca. */
export const imageUrl = (kind: ImageKind, version: number) => `${base}/${kind}?v=${version}`;

export const getProfileStats = (signal?: AbortSignal) => apiFetch<ProfileStats>(`${base}/stats`, { signal });

export const removeImage = (kind: ImageKind) => apiFetch<void>(`${base}/${kind}`, { method: 'DELETE' });

/** Envia a imagem crua (o `apiFetch` só fala JSON, então este caminho tem o próprio fetch). */
export async function uploadImage(kind: ImageKind, blob: Blob): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${base}/${kind}`, {
      method: 'PUT',
      body: blob,
      headers: { 'Content-Type': blob.type },
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'network_error');
  }
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    const code =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'unknown_error';
    throw new ApiError(res.status, code);
  }
}
