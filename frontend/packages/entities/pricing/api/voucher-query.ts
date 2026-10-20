import { queryOptions } from '@tanstack/react-query';
import { throwIfAborted } from '@repo/shared/lib';
import { unwrapApiResult } from '@repo/shared/api';
import { voucherPageSchema, type Voucher } from '../model/voucher.schema';
import type { PricingReadDependencies } from './pricing-query';

export const voucherPath = (accommodationId: string, voucherId?: string) =>
  `/api/pricing/accommodations/${encodeURIComponent(accommodationId)}/vouchers` +
  (voucherId ? '/' + encodeURIComponent(voucherId) : '');

export const voucherKeys = {
  all: (sessionScope: string, accommodationId: string) =>
    ['pricing', sessionScope, accommodationId, 'voucher'] as const,
  collection: (sessionScope: string, accommodationId: string) =>
    ['pricing', sessionScope, accommodationId, 'voucher', 'collection'] as const,
};

/** Every voucher of the hotel, inactive ones included, read page by page (the backend caps a page at 100). */
export function voucherCollectionQueryOptions({ client, sessionScope, accommodationId }: PricingReadDependencies) {
  return queryOptions({
    queryKey: voucherKeys.collection(sessionScope, accommodationId),
    queryFn: async ({ signal }) => {
      const vouchers = new Map<string, Voucher>();
      for (let page = 0; ; page++) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await client.request(voucherPath(accommodationId), voucherPageSchema, { query: { page, size: 100 }, signal }),
        );
        for (const voucher of result.items) vouchers.set(voucher.id, voucher);
        if (!result.hasNext) return [...vouchers.values()];
      }
    },
  });
}
