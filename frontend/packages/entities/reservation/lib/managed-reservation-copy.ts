import type { Message } from '@repo/shared/i18n';
import { erasedPersonLabel } from '@repo/shared/lib';
import type { ManagedReservation } from '../model/managed-reservation.schema';
import type { ManagedReservationTiming } from './managed-reservation-timing';

export const managedReservationStatusLabels: Readonly<Record<ManagedReservation['status'], Message>> = {
  IN_HOUSE: { key: 'Đang ở' },
  CHECKED_OUT: { key: 'Đã trả phòng' },
};
export const managedReservationCheckoutStageLabels: Readonly<
  Record<NonNullable<ManagedReservation['checkoutStage']>, Message>
> = {
  IN_PROGRESS: { key: 'Đang trả phòng' },
  AWAITING_INSPECTION: { key: 'Chờ kiểm phòng' },
  AWAITING_PAYMENT: { key: 'Chờ thanh toán' },
};
/** The server owns checkout progress. A started checkout takes the timing badge's place. */
export function managedReservationCardNotice(
  stay: Pick<ManagedReservation, 'checkoutStage'>,
  timing: ManagedReservationTiming | undefined,
): { label: Message; tone: 'warning' | 'danger' } | null {
  if (stay.checkoutStage) return { label: managedReservationCheckoutStageLabels[stay.checkoutStage], tone: 'warning' };
  if (timing === 'overdue' || timing === 'due-out')
    return { label: managedReservationTimingLabels[timing], tone: timing === 'overdue' ? 'danger' : 'warning' };
  return null;
}
export const managedReservationTimingLabels: Readonly<Record<ManagedReservationTiming, Message>> = {
  overdue: { key: 'Quá giờ trả phòng' },
  'due-out': { key: 'Trả phòng hôm nay' },
  upcoming: { key: 'Đang lưu trú' },
  'checked-out': { key: 'Đã trả phòng' },
};
type ManagedOccupant = ManagedReservation['occupants'][number];
/** A name to show, or the message that stands in for it. */
export type OccupantLabel = { name: string; missing?: undefined } | { name: null; missing: Message };

/**
 * What a screen says for a stay occupant. A deleted person (`erased`) is said so whoever looks; a name the viewer may
 * not read says `hidden`. Neither ever falls back to another person's booking data.
 */
export function managedOccupantLabel(
  person: Pick<ManagedOccupant, 'fullName' | 'erased'> | undefined,
  namesReadable: boolean,
  hidden: Message,
): OccupantLabel {
  if (person?.erased) return { name: null, missing: erasedPersonLabel };
  const name = namesReadable ? person?.fullName?.trim() : null;
  return name ? { name } : { name: null, missing: hidden };
}

/** The stay's guest for a one-line label: the primary occupant, else the first one. */
export function managedReservationGuestLabel(
  stay: Pick<ManagedReservation, 'occupants'>,
  namesReadable = true,
): OccupantLabel {
  const person = stay.occupants.find((occupant) => occupant.isPrimary) ?? stay.occupants[0];
  return managedOccupantLabel(person, namesReadable, { key: 'Khách lưu trú' });
}
