import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createPropertyApi } from './property-api';
import { propertyKeys } from './property-query';
import type { PropertyCatalogInput } from '../model/property.schema';

export interface PropertyCollectionDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
type CatalogFilter = Omit<PropertyCatalogInput, 'page' | 'size'>;
const filters = (input: CatalogFilter) => ({
  active: input.active ?? (input.includeInactive ? null : true),
  includeInactive: input.includeInactive ?? false,
});
async function collect<T extends { id: string }>(
  read: (page: number) => Promise<{ items: T[]; hasNext: boolean }>,
  signal: AbortSignal,
) {
  const items = new Map<string, T>();
  for (let page = 0; ; page++) {
    throwIfAborted(signal);
    const result = await read(page);
    for (const item of result.items) items.set(item.id, item);
    if (!result.hasNext) return [...items.values()];
  }
}
export function roomCollectionQueryOptions(d: PropertyCollectionDependencies, input: CatalogFilter = {}) {
  return queryOptions({
    // Occupancy and housekeeping change from other users, not only this query client's mutations.
    refetchInterval: 15_000,
    queryKey: [...propertyKeys.roomLists(d.sessionScope, d.accommodationId), 'collection', filters(input)],
    queryFn: ({ signal }) =>
      collect(
        async (page) =>
          unwrapApiResult(
            await createPropertyApi(d.client).listRooms(d.accommodationId, { ...input, page, size: 100 }, signal),
          ),
        signal,
      ),
  });
}
export function floorCollectionQueryOptions(d: PropertyCollectionDependencies, input: CatalogFilter = {}) {
  return queryOptions({
    queryKey: [...propertyKeys.floorLists(d.sessionScope, d.accommodationId), 'collection', filters(input)],
    queryFn: ({ signal }) =>
      collect(
        async (page) =>
          unwrapApiResult(
            await createPropertyApi(d.client).listFloors(d.accommodationId, { ...input, page, size: 100 }, signal),
          ),
        signal,
      ),
  });
}
export function roomTypeCollectionQueryOptions(d: PropertyCollectionDependencies, input: CatalogFilter = {}) {
  return queryOptions({
    queryKey: [...propertyKeys.roomTypeLists(d.sessionScope, d.accommodationId), 'collection', filters(input)],
    queryFn: ({ signal }) =>
      collect(
        async (page) =>
          unwrapApiResult(
            await createPropertyApi(d.client).listRoomTypes(d.accommodationId, { ...input, page, size: 100 }, signal),
          ),
        signal,
      ),
  });
}

export function roomStatusCollectionQueryOptions(d: PropertyCollectionDependencies, input: CatalogFilter = {}) {
  return queryOptions({
    queryKey: [...propertyKeys.roomStatusLists(d.sessionScope, d.accommodationId), 'collection', filters(input)],
    queryFn: ({ signal }) =>
      collect(
        async (page) =>
          unwrapApiResult(
            await createPropertyApi(d.client).listRoomStatuses(
              d.accommodationId,
              { ...input, page, size: 100 },
              signal,
            ),
          ),
        signal,
      ),
  });
}

export function accommodationCollectionQueryOptions(client: HttpClient, sessionScope: string) {
  return queryOptions({
    queryKey: [...propertyKeys.accommodationLists(sessionScope), 'collection'],
    queryFn: ({ signal }) =>
      collect(
        async (page) =>
          unwrapApiResult(await createPropertyApi(client).listAccommodations({ page, size: 100 }, signal)),
        signal,
      ),
  });
}
