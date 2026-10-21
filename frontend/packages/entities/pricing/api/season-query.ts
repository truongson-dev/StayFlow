import { queryOptions } from '@tanstack/react-query';
import { throwIfAborted } from '@repo/shared/lib';
import { unwrapApiResult } from '@repo/shared/api';
import { seasonPageSchema, type Season } from '../model/season.schema';
import type { PricingReadDependencies } from './pricing-query';

export const seasonPath = (accommodationId: string, seasonId?: string) =>
  `/api/pricing/accommodations/${encodeURIComponent(accommodationId)}/seasons` +
  (seasonId ? '/' + encodeURIComponent(seasonId) : '');

export const seasonKeys = {
  all: (sessionScope: string, accommodationId: string) => ['pricing', sessionScope, accommodationId, 'season'] as const,
  collection: (sessionScope: string, accommodationId: string) =>
    ['pricing', sessionScope, accommodationId, 'season', 'collection'] as const,
};

/** Every season of the hotel, inactive ones included, read page by page (the backend caps a page at 100). */
export function seasonCollectionQueryOptions({ client, sessionScope, accommodationId }: PricingReadDependencies) {
  return queryOptions({
    queryKey: seasonKeys.collection(sessionScope, accommodationId),
    queryFn: async ({ signal }) => {
      const seasons = new Map<string, Season>();
      for (let page = 0; ; page++) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await client.request(seasonPath(accommodationId), seasonPageSchema, { query: { page, size: 100 }, signal }),
        );
        for (const season of result.items) seasons.set(season.id, season);
        if (!result.hasNext) return [...seasons.values()];
      }
    },
  });
}
