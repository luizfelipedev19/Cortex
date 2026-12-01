import type { SearchQuery, SearchResponse } from '@cortex/shared';
import { apiFetch } from './client';
import { qs } from './query';

export const search = (query: Partial<SearchQuery>, signal?: AbortSignal) =>
  apiFetch<SearchResponse>(`/api/v1/search${qs(query)}`, { signal });
