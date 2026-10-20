import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import {
  einvoicePageSchema,
  einvoiceSchema,
  einvoiceProviderSchema,
  einvoiceSummarySchema,
  type Einvoice,
  type EinvoiceStatus,
} from '../model/einvoice.schema';

export const einvoicePath = (accommodationId: string, invoiceId?: string) =>
  `/api/einvoice/accommodations/${encodeURIComponent(accommodationId)}/invoices${invoiceId ? `/${encodeURIComponent(invoiceId)}` : ''}`;
export const einvoiceProviderPath = (accommodationId: string) =>
  `/api/einvoice/accommodations/${encodeURIComponent(accommodationId)}/provider`;

export function createEinvoiceApi(client: HttpClient) {
  return {
    detail: (id: string, invoiceId: string, signal?: AbortSignal) =>
      client.request(einvoicePath(id, invoiceId), einvoiceSchema, { signal }),
    list: (id: string, input: { status?: EinvoiceStatus; page?: number; size?: number }, signal?: AbortSignal) =>
      client.request(einvoicePath(id), einvoicePageSchema, { query: { ...input }, signal }),
    summary: (id: string, signal?: AbortSignal) =>
      client.request(`${einvoicePath(id)}/summary`, einvoiceSummarySchema, { signal }),
    /** `null` when the accommodation has no MISA connection yet (204). */
    provider: (id: string, signal?: AbortSignal) =>
      client.request(
        einvoiceProviderPath(id),
        einvoiceProviderSchema.optional().transform((value) => value ?? null),
        { signal },
      ),
  };
}

export interface EinvoiceDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}
export const einvoiceKeys = {
  scope: (scope: string, id: string) => ['einvoice', scope, id] as const,
  invoices: (scope: string, id: string) => ['einvoice', scope, id, 'invoices'] as const,
  list: (scope: string, id: string, status?: EinvoiceStatus) =>
    ['einvoice', scope, id, 'invoices', 'list', { status }] as const,
  summary: (scope: string, id: string) => ['einvoice', scope, id, 'invoices', 'summary'] as const,
  provider: (scope: string, id: string) => ['einvoice', scope, id, 'provider'] as const,
};

export function einvoiceCollectionQueryOptions(d: EinvoiceDependencies, status?: EinvoiceStatus) {
  return queryOptions({
    queryKey: einvoiceKeys.list(d.sessionScope, d.accommodationId, status),
    queryFn: async ({ signal }) => {
      const invoices = new Map<string, Einvoice>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createEinvoiceApi(d.client).list(d.accommodationId, { status, page, size: 100 }, signal),
        );
        for (const invoice of result.items) invoices.set(invoice.id, invoice);
        if (!result.hasNext) return [...invoices.values()];
      }
    },
  });
}
export function einvoiceSummaryQueryOptions(d: EinvoiceDependencies) {
  return queryOptions({
    queryKey: einvoiceKeys.summary(d.sessionScope, d.accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createEinvoiceApi(d.client).summary(d.accommodationId, signal)),
  });
}
export function einvoiceProviderQueryOptions(d: EinvoiceDependencies) {
  return queryOptions({
    queryKey: einvoiceKeys.provider(d.sessionScope, d.accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createEinvoiceApi(d.client).provider(d.accommodationId, signal)),
  });
}
