import type { HttpClient } from '@repo/shared/api';
import {
  cashShiftClosersSchema,
  cashShiftPageSchema,
  cashShiftSchema,
  currentCashShiftSchema,
  type CashShiftHistoryFilter,
} from '../model/cash-shift.schema';

export const cashShiftPath = (accommodationId: string, path = '') =>
  `/api/finance/accommodations/${encodeURIComponent(accommodationId)}/cash-shifts${path}`;

export function createCashShiftApi(client: HttpClient) {
  return {
    list: (
      accommodationId: string,
      input: CashShiftHistoryFilter & { page?: number; size?: number },
      signal?: AbortSignal,
    ) => client.request(cashShiftPath(accommodationId), cashShiftPageSchema, { query: { ...input }, signal }),
    current: (accommodationId: string, signal?: AbortSignal) =>
      client.request(cashShiftPath(accommodationId, '/current'), currentCashShiftSchema, {
        signal,
        cache: 'no-store',
      }),
    closersOnDuty: (accommodationId: string, signal?: AbortSignal) =>
      client.request(cashShiftPath(accommodationId, '/closers-on-duty'), cashShiftClosersSchema, {
        signal,
        cache: 'no-store',
      }),
    detail: (accommodationId: string, id: string, signal?: AbortSignal) =>
      client.request(cashShiftPath(accommodationId, `/${encodeURIComponent(id)}`), cashShiftSchema, { signal }),
  };
}
