import type { ReservationStatusFilter } from '@/pages/hotel-reservations';

const prefix = '/hotel/reservations/';

export const reservationPath = (id: string) => `${prefix}${encodeURIComponent(id)}`;

/** Opaque server IDs stay in the route; query fields select presentation only and carry no guest data. */
export function reservationIdFromPath(path: string): string | undefined {
  if (!path.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(path.slice(prefix.length)) || undefined;
  } catch {
    return undefined;
  }
}

export function reservationStatusFromSearch(value: string | null | undefined): ReservationStatusFilter {
  return value === 'due-out' || value === 'overdue' ? value : 'all';
}
