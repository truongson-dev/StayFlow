import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import { createCashBookApi } from './cash-book-api';
import type { CashEntry, CashEntryFilter } from '../model/cash-book.schema';

export interface CashBookDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

export const cashBookKeys = {
  scope: (scope: string, id: string) => ['cash-book', scope, id] as const,
  businessDate: (scope: string, id: string) => ['cash-book', scope, id, 'business-date'] as const,
  currentSummary: (scope: string, id: string) => ['cash-book', scope, id, 'current-summary'] as const,
  entries: (scope: string, id: string, filter: CashEntryFilter = {}) =>
    ['cash-book', scope, id, 'entries', { ...filter }] as const,
  summary: (scope: string, id: string, filter: CashEntryFilter = {}) =>
    ['cash-book', scope, id, 'summary', { ...filter }] as const,
};

/** Reads the accounting date with the cash-book permission, independently of cash-shift/closing rights. */
export function cashBusinessDateQueryOptions(d: CashBookDependencies) {
  return queryOptions({
    queryKey: cashBookKeys.businessDate(d.sessionScope, d.accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createCashBookApi(d.client).businessDate(d.accommodationId, signal)),
    retry: false,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

/** The displayed date and amounts refer to the same explicit period, even if another user closes meanwhile. */
export function currentCashSummaryQueryOptions(d: CashBookDependencies) {
  return queryOptions({
    queryKey: cashBookKeys.currentSummary(d.sessionScope, d.accommodationId),
    queryFn: async ({ signal }) => {
      const api = createCashBookApi(d.client);
      const { businessDate } = unwrapApiResult(await api.businessDate(d.accommodationId, signal));
      throwIfAborted(signal);
      const summary = unwrapApiResult(
        await api.summary(d.accommodationId, { from: businessDate, to: businessDate }, signal),
      );
      return { businessDate, summary };
    },
    retry: false,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

/** Every page of one filter, so totals and local paging never show a partial book. */
export function cashEntryCollectionQueryOptions(d: CashBookDependencies, filter: CashEntryFilter = {}) {
  return queryOptions({
    queryKey: cashBookKeys.entries(d.sessionScope, d.accommodationId, filter),
    queryFn: async ({ signal }) => {
      const entries = new Map<string, CashEntry>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createCashBookApi(d.client).listEntries(d.accommodationId, { ...filter, page, size: 100 }, signal),
        );
        for (const entry of result.items) entries.set(entry.id, entry);
        if (!result.hasNext) return [...entries.values()];
      }
    },
  });
}

/** Period totals omit same-date correction pairs and preserve cross-date correction movements. */
export function cashSummaryQueryOptions(d: CashBookDependencies, filter: CashEntryFilter = {}) {
  return queryOptions({
    queryKey: cashBookKeys.summary(d.sessionScope, d.accommodationId, filter),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createCashBookApi(d.client).summary(d.accommodationId, filter, signal)),
  });
}
