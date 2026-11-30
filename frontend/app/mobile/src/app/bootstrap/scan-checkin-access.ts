import { hasPermission, type MyAccess } from '@repo/entities/access';

/**
 * Guest check-in is core reception work in every hotel, so the Mobile scan tab does not depend on the hotel's PMS
 * mode (native StayFlow, an external PMS or none): only the receptionist role with the booking and check-in permissions
 * sees it. UI affordance only; the backend authorizes the handoff.
 */
export function hasScanCheckinAccess(access: MyAccess | null | undefined): boolean {
  return (
    access?.roleCodes.includes('receptionist') === true &&
    hasPermission(access, 'booking.booking.read') &&
    hasPermission(access, 'guest.checkin_group.read') &&
    hasPermission(access, 'booking.stay.check_in')
  );
}
