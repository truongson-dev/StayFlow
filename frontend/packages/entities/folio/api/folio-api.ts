import type { HttpClient } from '@repo/shared/api';
import { bookingFoliosSchema } from '../model/booking-folios.schema';
import { folioSchema } from '../model/folio.schema';
import { receivablePartiesSchema } from '../model/receivable-party.schema';

export const bookingBillingPath = (accommodationId: string, bookingId: string, path = '') =>
  `/api/billing/accommodations/${encodeURIComponent(accommodationId)}/bookings/${encodeURIComponent(bookingId)}${path}`;

export const folioBillingPath = (accommodationId: string, folioId: string, path = '') =>
  `/api/billing/accommodations/${encodeURIComponent(accommodationId)}/folios/${encodeURIComponent(folioId)}${path}`;
export const reservationBillingPath = (accommodationId: string, reservationId: string, path = '') =>
  `/api/billing/accommodations/${encodeURIComponent(accommodationId)}/reservations/${encodeURIComponent(reservationId)}${path}`;

export function createFolioApi(client: HttpClient) {
  return {
    /** The one or two folios covering this stay. */
    reservationFolios: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(reservationBillingPath(accommodationId, reservationId, '/folio'), bookingFoliosSchema, {
        signal,
        cache: 'no-store',
      }),
    /** Every folio of the booking, each with the rooms it covers. */
    bookingFolios: (accommodationId: string, bookingId: string, signal?: AbortSignal) =>
      client.request(bookingBillingPath(accommodationId, bookingId, '/folios'), bookingFoliosSchema, {
        signal,
        cache: 'no-store',
      }),
    /** A read-only summary of the booking: several folios come back merged, so it is never a target for money. */
    folio: (accommodationId: string, bookingId: string, signal?: AbortSignal) =>
      client.request(bookingBillingPath(accommodationId, bookingId, '/folio'), folioSchema, {
        signal,
        cache: 'no-store',
      }),
    /** Debtors the accommodation already has, by name ignoring accents and case; an empty text lists the latest ones. */
    receivableParties: (accommodationId: string, q: string, signal?: AbortSignal) =>
      client.request(
        `/api/billing/accommodations/${encodeURIComponent(accommodationId)}/receivable-parties`,
        receivablePartiesSchema,
        { query: { q, size: 20 }, signal, cache: 'no-store' },
      ),
  };
}
