import { zonedDate } from '@repo/shared/lib';
import type { ManagedReservation } from '../model/managed-reservation.schema';

export type ManagedReservationTiming = 'overdue' | 'due-out' | 'upcoming' | 'checked-out';
/** The server owns overdue. Today's departure is a hotel-calendar presentation grouping, not a change to the stay. */
export function managedReservationTiming(
  stay: Pick<ManagedReservation, 'status' | 'checkOut' | 'overdue'>,
  scope: { today: string; timeZone: string },
) {
  const departureDate = zonedDate(stay.checkOut, scope.timeZone);
  const kind: ManagedReservationTiming =
    stay.status === 'CHECKED_OUT'
      ? 'checked-out'
      : stay.overdue
        ? 'overdue'
        : departureDate === scope.today
          ? 'due-out'
          : 'upcoming';
  return { kind, departureDate };
}
