import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type ApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import { guestItemPageSchema, guestOrderPageSchema, guestOrderPreviewSchema } from '../model/guest-minimart.schema';

/** The guest's own minimart: only the guest access token of a stay in the accommodation may call it. */
export const guestMinimartPath = (accommodationId: string) =>
  `/api/inventory/accommodations/${encodeURIComponent(accommodationId)}/guest`;

export function createGuestMinimartApi(client: HttpClient) {
  return {
    listItems: (id: string, page: number, signal?: AbortSignal) =>
      client.request(`${guestMinimartPath(id)}/items`, guestItemPageSchema, { query: { page, size: 100 }, signal }),
    listOrders: (id: string, page: number, signal?: AbortSignal) =>
      client.request(`${guestMinimartPath(id)}/orders`, guestOrderPageSchema, { query: { page, size: 100 }, signal }),
  };
}

export interface GuestMinimartDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export const guestMinimartKeys = {
  scope: (scope: string, id: string) => ['guest-minimart', scope, id] as const,
  items: (scope: string, id: string) => ['guest-minimart', scope, id, 'items'] as const,
  orders: (scope: string, id: string) => ['guest-minimart', scope, id, 'orders'] as const,
};

/** Reads every page; the catalog and one stay's orders are small, so screens filter them locally. */
async function collect<T extends { id: string }>(
  read: (page: number) => Promise<ApiResult<{ items: T[]; hasNext: boolean }>>,
  signal: AbortSignal,
) {
  const rows = new Map<string, T>();
  for (let page = 0; ; page += 1) {
    throwIfAborted(signal);
    const result = unwrapApiResult(await read(page));
    for (const row of result.items) rows.set(row.id, row);
    if (!result.hasNext) return [...rows.values()];
  }
}

export function guestItemCollectionQueryOptions(d: GuestMinimartDependencies) {
  return queryOptions({
    queryKey: guestMinimartKeys.items(d.sessionScope, d.accommodationId),
    queryFn: ({ signal }) =>
      collect((page) => createGuestMinimartApi(d.client).listItems(d.accommodationId, page, signal), signal),
  });
}

export function guestOrderCollectionQueryOptions(d: GuestMinimartDependencies) {
  return queryOptions({
    queryKey: guestMinimartKeys.orders(d.sessionScope, d.accommodationId),
    queryFn: ({ signal }) =>
      collect((page) => createGuestMinimartApi(d.client).listOrders(d.accommodationId, page, signal), signal),
  });
}

/** What the guest has selected: the backend prices it and returns the authoritative total. */
export function guestOrderPreviewQueryOptions(
  d: GuestMinimartDependencies & { getScope: () => string | null },
  items: { itemId: string; qty: number }[],
) {
  const ordered = [...items].sort((a, b) => a.itemId.localeCompare(b.itemId));
  return queryOptions({
    queryKey: ['guest-order-preview', d.sessionScope, d.accommodationId, ordered] as const,
    queryFn: async ({ signal }) => {
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const preview = unwrapApiResult(
        await d.client.request(`${guestMinimartPath(d.accommodationId)}/orders/preview`, guestOrderPreviewSchema, {
          method: 'POST',
          json: { items: ordered },
          signal,
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      return preview;
    },
    retry: false,
  });
}
