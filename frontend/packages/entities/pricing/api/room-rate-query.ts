import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult } from '@repo/shared/api';
import { roomTypeRateListSchema } from '../model/room-rate.schema';
import type { PricingReadDependencies } from './pricing-query';

export const roomRatePath = (accommodationId: string, roomTypeId?: string) =>
  `/api/pricing/accommodations/${encodeURIComponent(accommodationId)}/room-type-rates` +
  (roomTypeId ? '/' + encodeURIComponent(roomTypeId) : '');

export const roomRateKeys = {
  all: (sessionScope: string, accommodationId: string) =>
    ['pricing', sessionScope, accommodationId, 'room-rate'] as const,
  list: (sessionScope: string, accommodationId: string) =>
    ['pricing', sessionScope, accommodationId, 'room-rate', 'list'] as const,
};

/** Every room type of the hotel, discontinued ones included, with its current price list. */
export function roomTypeRatesQueryOptions({ client, sessionScope, accommodationId }: PricingReadDependencies) {
  return queryOptions({
    queryKey: roomRateKeys.list(sessionScope, accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(roomRatePath(accommodationId), roomTypeRateListSchema, { signal })).items,
  });
}
