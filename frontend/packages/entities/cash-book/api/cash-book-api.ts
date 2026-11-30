import type { HttpClient } from '@repo/shared/api';
import {
  cashBusinessDateSchema,
  cashEntryPageSchema,
  cashSummarySchema,
  type CashEntryFilter,
} from '../model/cash-book.schema';

export const cashBookPath = (accommodationId: string) =>
  `/api/finance/accommodations/${encodeURIComponent(accommodationId)}/cash-entries`;

export function createCashBookApi(client: HttpClient) {
  return {
    businessDate: (id: string, signal?: AbortSignal) =>
      client.request(`${cashBookPath(id)}/business-date`, cashBusinessDateSchema, { signal }),
    listEntries: (id: string, input: CashEntryFilter & { page?: number; size?: number }, signal?: AbortSignal) =>
      client.request(cashBookPath(id), cashEntryPageSchema, { query: { ...input }, signal }),
    /** Totals preserve cross-date corrections; same-date void/reversal pairs are omitted. */
    summary: (id: string, filter: CashEntryFilter, signal?: AbortSignal) =>
      client.request(`${cashBookPath(id)}/summary`, cashSummarySchema, { query: { ...filter }, signal }),
  };
}
