import type { TagsResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { qs } from './query';

export const listTags = (q: string, signal?: AbortSignal) =>
  apiFetch<TagsResponse>(`/api/v1/tags${qs({ q })}`, { signal });
