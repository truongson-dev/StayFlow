import type { HttpClient } from '@repo/shared/api';
import { reservationSchema } from '../model/reservation.schema';

export function createReservationApi(client: HttpClient) {
  return {
    getReservationByCode: (accommodationId: string, code: string, signal?: AbortSignal) =>
      client.request(
        `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations/by-code/${encodeURIComponent(code.trim().toUpperCase())}`,
        reservationSchema,
        { signal },
      ),
    getReservation: (accommodationId: string, reservationId: string, signal?: AbortSignal) =>
      client.request(
        `/api/booking/accommodations/${encodeURIComponent(accommodationId)}/reservations/${encodeURIComponent(reservationId)}`,
        reservationSchema,
        { signal },
      ),
  };
}
