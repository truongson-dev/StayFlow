import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { auditEventSchema, auditPageSchema, auditCatalogSchema, type AuditFilters } from '../model/audit.schema';

export const auditPath = (hotel: string, suffix = '') =>
  `/api/audit/accommodations/${encodeURIComponent(hotel)}/events${suffix}`;
export function auditListQueryOptions(
  client: HttpClient,
  sessionScope: string,
  hotel: string,
  filters: AuditFilters,
  size = 50,
) {
  const normalized = {
    ...filters,
    size,
    actions: [...(filters.actions ?? [])].sort(),
    searchActions: [...(filters.searchActions ?? [])].sort(),
  };
  return infiniteQueryOptions({
    queryKey: ['audit', sessionScope, hotel, 'list', normalized] as const,
    initialPageParam: null as { beforeTime: string; beforeId: string } | null,
    queryFn: async ({ signal, pageParam }) => {
      const page = unwrapApiResult(
        await client.request(auditPath(hotel), auditPageSchema, {
          signal,
          cache: 'no-store',
          query: {
            ...filters,
            searchActions: normalized.searchActions.length ? normalized.searchActions.join(',') : undefined,
            actions: normalized.actions.length ? normalized.actions.join(',') : undefined,
            ...pageParam,
            size,
          },
        }),
      );
      if ((page.nextBeforeTime === null) !== (page.nextBeforeId === null)) throw new Error('Invalid audit cursor');
      const last = page.items.at(-1);
      if (page.nextBeforeId !== null && (page.nextBeforeId !== last?.id || page.nextBeforeTime !== last?.occurredAt))
        throw new Error('Invalid audit cursor');
      return page;
    },
    getNextPageParam: (page) =>
      page.nextBeforeTime !== null && page.nextBeforeId !== null
        ? { beforeTime: page.nextBeforeTime, beforeId: page.nextBeforeId }
        : undefined,
    retry: false,
  });
}
export function auditDetailQueryOptions(client: HttpClient, sessionScope: string, hotel: string, id: string) {
  return queryOptions({
    queryKey: ['audit', sessionScope, hotel, 'detail', id] as const,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          auditPath(hotel, `/${encodeURIComponent(id)}`),
          auditEventSchema.extend({ id: auditEventSchema.shape.id.refine((value) => value === id) }),
          { signal, cache: 'no-store' },
        ),
      ),
    retry: false,
  });
}
export function auditCatalogQueryOptions(client: HttpClient, sessionScope: string, hotel: string) {
  return queryOptions({
    queryKey: ['audit', sessionScope, hotel, 'catalog'] as const,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(auditPath(hotel, '/catalog'), auditCatalogSchema, { signal, cache: 'no-store' }),
      ),
    retry: false,
  });
}
