import type { FriendsOverview } from '@cortex/shared';
import { apiFetch } from './client';
import { json } from './query';

const base = '/api/v1/friends';

export const getFriends = (signal?: AbortSignal) => apiFetch<FriendsOverview>(base, { signal });
export const sendFriendRequest = (code: string) => apiFetch<void>(`${base}/requests`, json('POST', { code }));
export const acceptFriendRequest = (id: string) => apiFetch<void>(`${base}/requests/${id}/accept`, { method: 'POST' });
export const removeFriend = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
export const regenerateFriendCode = () => apiFetch<{ code: string }>(`${base}/code/regenerate`, { method: 'POST' });
export const setFriendVisibility = (visible: boolean) => apiFetch<void>(`${base}/visibility`, json('PUT', { visible }));
