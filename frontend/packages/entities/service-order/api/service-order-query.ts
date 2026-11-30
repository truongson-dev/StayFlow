import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import {
  pendingGuestCashListSchema,
  orderStockAdjustmentListSchema,
  serviceOrderPageSchema,
  serviceOrderPreviewSchema,
  serviceOrderSchema,
  type ServiceOrder,
  type ServiceOrderFilter,
  type PendingGuestCashFilter,
} from '../model/service-order.schema';

export const serviceOrderPath = (accommodationId: string, orderId?: string) =>
  `/api/inventory/accommodations/${encodeURIComponent(accommodationId)}/service-orders${orderId ? `/${encodeURIComponent(orderId)}` : ''}`;

export interface ServiceOrderPreviewItem {
  itemId: string;
  qty: number;
}

export function createServiceOrderApi(client: HttpClient) {
  return {
    detail: (id: string, orderId: string, signal?: AbortSignal) =>
      client.request(serviceOrderPath(id, orderId), serviceOrderSchema, { signal }),
    list: (id: string, input: ServiceOrderFilter & { page?: number; size?: number }, signal?: AbortSignal) =>
      client.request(serviceOrderPath(id), serviceOrderPageSchema, { query: { ...input }, signal }),
    preview: (id: string, items: readonly ServiceOrderPreviewItem[], signal?: AbortSignal) =>
      client.request(`${serviceOrderPath(id)}/preview`, serviceOrderPreviewSchema, {
        method: 'POST',
        json: { items },
        signal,
      }),
    pendingCash: (id: string, input: PendingGuestCashFilter, signal?: AbortSignal) =>
      client.request(`${serviceOrderPath(id)}/guest-cash`, pendingGuestCashListSchema, { query: { ...input }, signal }),
  };
}

export interface ServiceOrderDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export const serviceOrderKeys = {
  scope: (scope: string, id: string) => ['service-order', scope, id] as const,
  list: (scope: string, id: string, filter: ServiceOrderFilter = {}) =>
    ['service-order', scope, id, 'list', { ...filter }] as const,
  preview: (scope: string, id: string, items: readonly ServiceOrderPreviewItem[]) =>
    ['service-order', scope, id, 'preview', items] as const,
  pendingCash: (scope: string, id: string, filter: PendingGuestCashFilter = {}) =>
    ['service-order', scope, id, 'guest-cash', filter.bookingId ?? null, filter.reservationId ?? null] as const,
  reservation: (scope: string, id: string, reservationId: string, bookingId?: string) =>
    ['service-order', scope, id, 'reservation', reservationId, bookingId ?? null] as const,
};

/** What a desk sale of these items collects now, VAT added, computed by the backend like the cash line. */
export function serviceOrderPreviewQueryOptions(
  d: ServiceOrderDependencies,
  items: readonly ServiceOrderPreviewItem[],
) {
  return queryOptions({
    queryKey: serviceOrderKeys.preview(d.sessionScope, d.accommodationId, items),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createServiceOrderApi(d.client).preview(d.accommodationId, items, signal)),
    retry: false,
  });
}

/** Guest order cash housekeepers still hold for reception, optionally limited to a booking or stay, oldest first. */
export function pendingGuestCashQueryOptions(d: ServiceOrderDependencies, filter: PendingGuestCashFilter = {}) {
  return queryOptions({
    queryKey: serviceOrderKeys.pendingCash(d.sessionScope, d.accommodationId, filter),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createServiceOrderApi(d.client).pendingCash(d.accommodationId, filter, signal)),
  });
}

export function serviceOrderCollectionQueryOptions(d: ServiceOrderDependencies, filter: ServiceOrderFilter = {}) {
  return queryOptions({
    queryKey: serviceOrderKeys.list(d.sessionScope, d.accommodationId, filter),
    queryFn: ({ signal }) => collectOrders(d, filter, signal),
  });
}

async function collectOrders(d: ServiceOrderDependencies, filter: ServiceOrderFilter, signal: AbortSignal) {
  const orders = new Map<string, ServiceOrder>();
  for (let page = 0; ; page += 1) {
    throwIfAborted(signal);
    const result = unwrapApiResult(
      await createServiceOrderApi(d.client).list(d.accommodationId, { ...filter, page, size: 100 }, signal),
    );
    for (const order of result.items) orders.set(order.id, order);
    if (!result.hasNext) return [...orders.values()];
  }
}

/** Read only this stay and its legacy booking group; never scan the entire hotel history. */
export function reservationServiceOrdersQueryOptions(
  d: ServiceOrderDependencies,
  reservationId: string,
  bookingId?: string,
) {
  return queryOptions({
    queryKey: serviceOrderKeys.reservation(d.sessionScope, d.accommodationId, reservationId, bookingId),
    queryFn: async ({ signal }) => {
      const [stay, group] = await Promise.all([
        collectOrders(d, { reservationId }, signal),
        bookingId ? collectOrders(d, { bookingId }, signal) : Promise.resolve([]),
      ]);
      return [
        ...new Map(
          [...stay, ...group.filter((order) => order.reservationId === null)].map((order) => [order.id, order]),
        ).values(),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    },
  });
}

export function orderStockAdjustmentsQueryOptions(d: ServiceOrderDependencies, orderId: string) {
  return queryOptions({
    queryKey: [...serviceOrderKeys.scope(d.sessionScope, d.accommodationId), orderId, 'stock-adjustments'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await d.client.request(
          `${serviceOrderPath(d.accommodationId, orderId)}/stock-adjustments`,
          orderStockAdjustmentListSchema,
          { signal },
        ),
      ),
  });
}
