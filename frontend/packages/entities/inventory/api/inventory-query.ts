import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type ApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import {
  catalogItemPageSchema,
  catalogItemSchema,
  inventoryDocumentSchema,
  inventoryDocumentPageSchema,
  stockMovementPageSchema,
  supplierPageSchema,
  type CatalogItemFilter,
  type InventoryDocumentFilter,
  type StockMovementFilter,
  type SupplierFilter,
} from '../model/inventory.schema';

export const inventoryPath = (accommodationId: string) =>
  `/api/inventory/accommodations/${encodeURIComponent(accommodationId)}`;
type Paged<F> = F & { page?: number; size?: number };

export function createInventoryApi(client: HttpClient) {
  const path = (id: string, resource: string) => `${inventoryPath(id)}/${resource}`;
  return {
    item: (id: string, itemId: string, signal?: AbortSignal) =>
      client.request(path(id, `items/${encodeURIComponent(itemId)}`), catalogItemSchema, { signal }),
    document: (id: string, documentId: string, signal?: AbortSignal) =>
      client.request(path(id, `documents/${encodeURIComponent(documentId)}`), inventoryDocumentSchema, { signal }),
    listSuppliers: (id: string, input: Paged<SupplierFilter>, signal?: AbortSignal) =>
      client.request(path(id, 'suppliers'), supplierPageSchema, { query: { ...input }, signal }),
    listItems: (id: string, input: Paged<CatalogItemFilter>, signal?: AbortSignal) =>
      client.request(path(id, 'items'), catalogItemPageSchema, { query: { ...input }, signal }),
    listDocuments: (id: string, input: Paged<InventoryDocumentFilter>, signal?: AbortSignal) =>
      client.request(path(id, 'documents'), inventoryDocumentPageSchema, { query: { ...input }, signal }),
    listMovements: (id: string, input: Paged<StockMovementFilter>, signal?: AbortSignal) =>
      client.request(path(id, 'movements'), stockMovementPageSchema, { query: { ...input }, signal }),
  };
}

export interface InventoryDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
type Resource = 'suppliers' | 'items' | 'documents' | 'movements';
export const inventoryKeys = {
  scope: (scope: string, id: string) => ['inventory', scope, id] as const,
  resource: (scope: string, id: string, resource: Resource) => ['inventory', scope, id, resource] as const,
  list: (scope: string, id: string, resource: Resource, filter: object = {}) =>
    ['inventory', scope, id, resource, { ...filter }] as const,
};

/** Reads every page of one filter; lists are catalog-sized and paged locally. */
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

export function supplierCollectionQueryOptions(d: InventoryDependencies, filter: SupplierFilter = {}) {
  return queryOptions({
    queryKey: inventoryKeys.list(d.sessionScope, d.accommodationId, 'suppliers', filter),
    queryFn: ({ signal }) =>
      collect(
        (page) => createInventoryApi(d.client).listSuppliers(d.accommodationId, { ...filter, page, size: 100 }, signal),
        signal,
      ),
  });
}
export function catalogItemCollectionQueryOptions(d: InventoryDependencies, filter: CatalogItemFilter = {}) {
  return queryOptions({
    queryKey: inventoryKeys.list(d.sessionScope, d.accommodationId, 'items', filter),
    queryFn: ({ signal }) =>
      collect(
        (page) => createInventoryApi(d.client).listItems(d.accommodationId, { ...filter, page, size: 100 }, signal),
        signal,
      ),
  });
}
export function inventoryDocumentCollectionQueryOptions(
  d: InventoryDependencies,
  filter: InventoryDocumentFilter = {},
) {
  return queryOptions({
    queryKey: inventoryKeys.list(d.sessionScope, d.accommodationId, 'documents', filter),
    queryFn: ({ signal }) =>
      collect(
        (page) => createInventoryApi(d.client).listDocuments(d.accommodationId, { ...filter, page, size: 100 }, signal),
        signal,
      ),
  });
}
export function stockMovementCollectionQueryOptions(d: InventoryDependencies, filter: StockMovementFilter = {}) {
  return queryOptions({
    queryKey: inventoryKeys.list(d.sessionScope, d.accommodationId, 'movements', filter),
    queryFn: ({ signal }) =>
      collect(
        (page) => createInventoryApi(d.client).listMovements(d.accommodationId, { ...filter, page, size: 100 }, signal),
        signal,
      ),
  });
}
