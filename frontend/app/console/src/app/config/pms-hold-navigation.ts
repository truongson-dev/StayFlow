import type { PmsHoldTarget } from '@repo/entities/pms';
import { cashShiftPath, debtPath } from './finance-navigation';

/** The permission that lets the Owner read the record a hold row opens; without it the row offers no "Mở". */
export function holdPermission(target: PmsHoldTarget): string {
  switch (target.kind) {
    case 'booking':
      return 'booking.booking.read';
    case 'reservation':
      return 'reservation.reservation.read';
    case 'debt':
      return 'finance.debt.read';
    case 'cash-shift':
      return 'finance.cash_shift.read';
  }
}

/** The finance screen a debt or cash shift hold opens; bookings and reservations use their own openers. */
export function financeHoldPath(
  target: Extract<PmsHoldTarget, { kind: 'debt' | 'cash-shift' }>,
  accommodationId: string,
): string {
  return target.kind === 'debt' ? debtPath(target.id, accommodationId) : cashShiftPath(target.id, accommodationId);
}
