import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { checkinGroupPath } from './checkin-group-api';

/** Source: backend guest CheckinOptionsResponse; `accommodationName` names the hotel the public link declares to. */
export const checkinOptionsSchema = z.object({
  accommodationName: z.string(),
  today: z.iso.date(),
  maxCheckInDate: z.iso.date(),
  roomTypes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      maxAdult: z.number().int(),
      maxChildren: z.number().int(),
      /** Null/absent: no date range, older backend, or inventory managed by an external PMS. */
      availableCount: z.number().int().nonnegative().nullish(),
    }),
  ),
  /** A group of two or more guests chooses how it pays; never at a hotel whose money lives in an external PMS. */
  asksGroupPayment: z.boolean(),
});
export type CheckinOptions = z.infer<typeof checkinOptionsSchema>;
export interface CheckinAvailabilityDates {
  checkInDate: string;
  checkOutDate: string;
}
/** The public options read as a result, for a caller that must tell a missing hotel from a failed request. */
export function requestCheckinOptions(
  client: HttpClient,
  accommodationId: string,
  signal: AbortSignal,
  dates?: CheckinAvailabilityDates,
) {
  return client.request(`${checkinGroupPath(accommodationId)}/options`, checkinOptionsSchema, {
    signal,
    ...(dates ? { query: { ...dates } } : {}),
    omitAuthorization: true,
    cache: 'no-store',
  });
}
export function checkinOptionsQueryOptions(
  client: HttpClient,
  accommodationId: string,
  dates?: CheckinAvailabilityDates,
) {
  return queryOptions({
    queryKey: dates ? ['checkin-options', accommodationId, dates] : ['checkin-options', accommodationId],
    staleTime: 0,
    queryFn: async ({ signal }) => unwrapApiResult(await requestCheckinOptions(client, accommodationId, signal, dates)),
  });
}
