import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  businessDayChecklistSchema,
  businessDayHistorySchema,
  closedBusinessDaySchema,
} from '../model/business-day.schema';

export const businessDayPath = (accommodationId: string, path = '') =>
  `/api/finance/accommodations/${encodeURIComponent(accommodationId)}/business-days${path}`;
export const businessDayKeys = {
  scope: (sessionScope: string, accommodationId: string) => ['business-day', sessionScope, accommodationId] as const,
  history: (sessionScope: string, accommodationId: string) =>
    ['business-day', sessionScope, accommodationId, 'history'] as const,
  closed: (sessionScope: string, accommodationId: string, date: string) =>
    ['business-day', sessionScope, accommodationId, 'closed', date] as const,
  current: (sessionScope: string, accommodationId: string) =>
    ['business-day', sessionScope, accommodationId, 'current'] as const,
};

export function businessDayHistoryQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  const schema = businessDayHistorySchema.extend({
    items: z.array(closedBusinessDaySchema.extend({ accommodationId: z.literal(accommodationId) })),
  });
  return infiniteQueryOptions({
    queryKey: businessDayKeys.history(sessionScope, accommodationId),
    initialPageParam: null as string | null,
    queryFn: async ({ signal, pageParam }) => {
      const page = unwrapApiResult(
        await client.request(businessDayPath(accommodationId), schema, {
          query: { before: pageParam ?? undefined, size: 20 },
          signal,
          cache: 'no-store',
        }),
      );
      const dates = page.items.map((row) => row.businessDate);
      if (
        dates.some(
          (date, index) => (pageParam !== null && date >= pageParam) || (index > 0 && date >= dates[index - 1]!),
        ) ||
        (page.nextBefore !== null && page.nextBefore !== dates.at(-1))
      )
        throw new Error('Invalid business-day history cursor');
      return page;
    },
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    retry: false,
  });
}

export function closedBusinessDayQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  date: string,
) {
  return queryOptions({
    queryKey: businessDayKeys.closed(sessionScope, accommodationId, date),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          businessDayPath(accommodationId, `/${encodeURIComponent(date)}`),
          closedBusinessDaySchema.extend({
            accommodationId: z.literal(accommodationId),
            businessDate: z.literal(date),
          }),
          { signal, cache: 'no-store' },
        ),
      ),
    retry: false,
  });
}
export function businessDayChecklistQueryOptions(client: HttpClient, sessionScope: string, accommodationId: string) {
  return queryOptions({
    queryKey: businessDayKeys.current(sessionScope, accommodationId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(businessDayPath(accommodationId, '/current'), businessDayChecklistSchema, {
          signal,
          cache: 'no-store',
        }),
      ),
  });
}
