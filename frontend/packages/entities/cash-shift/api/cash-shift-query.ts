import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { throwIfAborted } from '@repo/shared/lib';
import type { CashShift, CashShiftHistoryFilter } from '../model/cash-shift.schema';
import { createCashShiftApi } from './cash-shift-api';

export const cashShiftKeys = {
  all: (sessionScope: string, accommodationId: string) => ['cash-shift', sessionScope, accommodationId] as const,
  current: (sessionScope: string, accommodationId: string) =>
    ['cash-shift', sessionScope, accommodationId, 'current'] as const,
  closers: (sessionScope: string, accommodationId: string) =>
    ['cash-shift', sessionScope, accommodationId, 'closers-on-duty'] as const,
  detail: (sessionScope: string, accommodationId: string, id: string) =>
    ['cash-shift', sessionScope, accommodationId, 'detail', id] as const,
  list: (sessionScope: string, accommodationId: string, filter: CashShiftHistoryFilter = {}) =>
    ['cash-shift', sessionScope, accommodationId, 'list', { ...filter }] as const,
};

export function currentCashShiftQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: cashShiftKeys.current(sessionScope, accommodationId),
    queryFn: async ({ signal }) => unwrapApiResult(await createCashShiftApi(client).current(accommodationId, signal)),
    refetchInterval: 60000,
  });
}

/** Who could close a cash shift while on duty; re-read each minute so a colleague who left stops covering. */
export function cashShiftClosersQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: cashShiftKeys.closers(sessionScope, accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createCashShiftApi(client).closersOnDuty(accommodationId, signal)),
    refetchInterval: 60000,
  });
}

export function cashShiftQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string, id: string) {
  return queryOptions({
    queryKey: cashShiftKeys.detail(sessionScope, accommodationId, id),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createCashShiftApi(client).detail(accommodationId, id, signal)),
  });
}

/** Every shift of the filter, open and closed, read page by page (the backend caps a page at 100). */
export function cashShiftHistoryQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  filter: CashShiftHistoryFilter = {},
) {
  return queryOptions({
    queryKey: cashShiftKeys.list(sessionScope, accommodationId, filter),
    queryFn: async ({ signal }) => {
      const shifts = new Map<string, CashShift>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createCashShiftApi(client).list(accommodationId, { ...filter, page, size: 100 }, signal),
        );
        for (const shift of result.items) shifts.set(shift.id, shift);
        if (!result.hasNext) return [...shifts.values()];
      }
    },
  });
}
