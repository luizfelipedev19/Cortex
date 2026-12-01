import type {
  CardAction,
  CardDetail,
  CardReviewsPage,
  CardsPage,
  CardsQuery,
  CreateCard,
  UpdateCard,
} from '@cortex/shared';
import { apiFetch } from './client';
import { json, qs } from './query';

const base = '/api/v1/cards';

export const listCards = (query: Partial<CardsQuery>, signal?: AbortSignal) =>
  apiFetch<CardsPage>(`${base}${qs(query)}`, { signal });
export const getCard = (id: string, signal?: AbortSignal) =>
  apiFetch<CardDetail>(`${base}/${id}`, { signal });
export const createCard = (body: CreateCard) => apiFetch<CardDetail>(base, json('POST', body));
export const updateCard = (id: string, body: UpdateCard) =>
  apiFetch<CardDetail>(`${base}/${id}`, json('PATCH', body));
export const deleteCard = (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' });
export const cardAction = (id: string, action: CardAction) =>
  apiFetch<CardDetail>(`${base}/${id}/${action}`, { method: 'POST' });
export const listCardReviews = (id: string, page: number, signal?: AbortSignal) =>
  apiFetch<CardReviewsPage>(`${base}/${id}/reviews${qs({ page })}`, { signal });
