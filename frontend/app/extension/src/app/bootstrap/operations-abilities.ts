import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { OperationTab } from '@/widgets/operations-shell';

/** What the signed-in person may do in the workspace, read from the access in force (on duty or not). */
export function operationsAbilities(access: MyAccess, nativePms: boolean | undefined) {
  const allowed = (code: string) => hasPermission(access, code);
  const canPmsOnboard = allowed('property.pms_sync.onboard');
  const canCreateTask = allowed('task.task.create') && access.roleCodes.includes('receptionist');
  const canBooking = allowed('booking.booking.read');
  const canCheckIn = canBooking && allowed('booking.stay.check_in');
  // Bookings are received only where StayFlow is the PMS: an external PMS hotel keeps none and the backend refuses to
  // check one in. An unknown mode never implies native, so the guests are then typed as a walk-in.
  const canSearchBookings = canCheckIn && nativePms === true;
  const canCheckOut = canBooking && allowed('booking.stay.check_out');
  const canNativeCheckout = allowed('booking.stay.check_out');
  const canManaged = allowed('reservation.reservation.read');
  const canNativePending = canManaged && canNativeCheckout;
  const canManual = allowed('booking.stay.check_in');
  const canWalkIn = canManual && allowed('guest.checkin_group.read');
  const canReadShift = allowed('finance.cash_shift.read');
  const canManageShift = canReadShift && (allowed('finance.cash_shift.open') || allowed('finance.cash_shift.close'));
  const canOpenShift = canReadShift && allowed('finance.cash_shift.open');
  const canCloseShift = canReadShift && allowed('finance.cash_shift.close');
  const tabs: OperationTab[] = [];
  if (canManual || canManaged) tabs.push('reservation');
  if (allowed('task.task.read') || canBooking || canNativePending) tabs.push('dispatch');
  if (allowed('staff.account.read')) tabs.push('staff');
  return {
    canPmsOnboard,
    canCreateTask,
    canBooking,
    canCheckIn,
    canSearchBookings,
    canCheckOut,
    canNativeCheckout,
    canManaged,
    canNativePending,
    canManual,
    canWalkIn,
    canReadShift,
    canManageShift,
    canOpenShift,
    canCloseShift,
    tabs,
  };
}

export type OperationsAbilities = ReturnType<typeof operationsAbilities>;
