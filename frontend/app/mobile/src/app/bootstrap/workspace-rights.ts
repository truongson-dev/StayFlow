import { hasPermission, type MyAccess } from '@repo/entities/access';
import { isNativePmsMode, type Accommodation } from '@repo/entities/property';
import type { Identity } from '@repo/entities/session';
import { isInternalChannel } from '@repo/entities/conversation';
import { moneyAccess } from './money-access';
import { hasScanCheckinAccess } from './scan-checkin-access';
import type { Screen } from './workspace-screen';

export type WorkspaceRights = ReturnType<typeof workspaceRights>;

/** What the workspace offers the actor, read from the access in force and the hotel's PMS mode. */
export function workspaceRights(
  access: MyAccess | undefined,
  accommodation: Pick<Accommodation, 'pmsProfileId'> | undefined,
  actorType: Identity['type'] | undefined,
) {
  const canReadTasks = hasPermission(access, 'task.task.read');
  // B44: a StayFlow PMS hotel creates stays at booking check-in and closes them at booking checkout. Manual
  // registration is hidden as in the Extension; the server refuses both (RESERVATION_NATIVE_PMS_BOOKING_REQUIRED,
  // RESERVATION_BOOKING_OWNED).
  const nativePms = isNativePmsMode(accommodation);
  const canScanCheckin = hasScanCheckinAccess(access);
  const canReadReservations = hasPermission(access, 'reservation.reservation.read');
  const canUpdateReservations = hasPermission(access, 'reservation.reservation.update');
  const canGenerateQr = hasPermission(access, 'reservation.qr.generate');
  const canReadRooms = hasPermission(access, 'property.room.read');
  const canRegister = !nativePms && canUpdateReservations && canGenerateQr && canReadRooms;
  const canReadStaff = hasPermission(access, 'staff.account.read');
  const canCreateStaff = hasPermission(access, 'staff.account.create');
  const canReadAccommodation = hasPermission(access, 'property.accommodation.read');
  const canReadBusiness = hasPermission(access, 'configuration.business_policy.read');
  const canReadSystem = hasPermission(access, 'configuration.system_flag.read');
  const canReadChannels = hasPermission(access, 'communication.channel.read');
  const canMonitorProcess = hasPermission(access, 'analytic.process.monitor');
  // T11: Home's cash, debt and revenue cards and the cash screen exist for native StayFlow hotels only.
  const { canReadCash, canReadDebts, canReadRevenue } = moneyAccess(accommodation, {
    canReadCash: hasPermission(access, 'finance.cash_entry.read'),
    canReadDebts: hasPermission(access, 'finance.debt.read'),
    canReadRevenue: hasPermission(access, 'reporting.dashboard.read'),
  });
  const canReadStock = hasPermission(access, 'inventory.item.read');
  const canVoice = (actorType === 'STAFF' || actorType === 'OWNER') && hasPermission(access, 'communication.voice.use');
  const managementNavigation =
    canReadStaff && (access?.type === 'OWNER' || access?.roleCodes.includes('manager') === true);
  const compactStaffNavigation =
    access?.type === 'STAFF' &&
    !access.roleCodes.includes('manager') &&
    access.roleCodes.some((roleCode) => roleCode === 'accountant' || roleCode === 'storekeeper');
  return {
    canReadTasks,
    nativePms,
    canScanCheckin,
    canReadReservations,
    canUpdateReservations,
    canGenerateQr,
    canReadRooms,
    canRegister,
    canReadStaff,
    canCreateStaff,
    canReadAccommodation,
    canReadBusiness,
    canReadSystem,
    canReadChannels,
    canMonitorProcess,
    canReadCash,
    canReadDebts,
    canReadRevenue,
    canReadStock,
    canVoice,
    managementNavigation,
    compactStaffNavigation,
  };
}

/** Whether the screen on display is still open to the actor; a revoked right replaces it with a notice. */
export function isScreenAllowed(
  screen: Screen,
  rights: WorkspaceRights,
  context: { access: MyAccess | undefined; identityId: string | undefined; hasInbox: boolean; hasToday: boolean },
) {
  switch (screen.name) {
    case 'scan-checkin':
      return rights.canScanCheckin;
    case 'notifications':
      return context.hasInbox;
    case 'tasks':
    case 'history':
    case 'task':
      return rights.canReadTasks;
    case 'reservations':
      return rights.canReadReservations || rights.canRegister;
    case 'register-reservation':
      return rights.canRegister;
    case 'reservation':
      return rights.canReadReservations;
    case 'staff':
    case 'staff-detail':
      return rights.canReadStaff;
    case 'create-staff':
      return rights.canCreateStaff;
    case 'staff-access':
      return hasPermission(context.access, 'authorization.staff_access.read');
    case 'staff-activity':
      return hasPermission(context.access, 'staff.activity.read') || screen.staff.id === context.identityId;
    case 'accommodation':
      return rights.canReadAccommodation;
    case 'configuration':
      return rights.canReadBusiness || rights.canReadSystem;
    case 'business-policy':
      return rights.canReadBusiness;
    case 'system-flag':
      return rights.canReadSystem;
    case 'process-maps':
    case 'process-map':
      return rights.canMonitorProcess;
    case 'cash-summary':
      return (rights.canReadCash || rights.canReadDebts) && context.hasToday;
    case 'inventory':
      return rights.canReadStock;
    case 'channel':
      return !isInternalChannel(screen.channel) || rights.canReadChannels;
    default:
      return true;
  }
}
