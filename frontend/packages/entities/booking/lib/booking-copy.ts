import type { Message } from '@repo/shared/i18n';
import { erasedPersonLabel } from '@repo/shared/lib';
import type {
  BookingRoomStatus,
  BookingSummary,
  BookingSource,
  BookingStatus,
  RatePlan,
  TapeChartSegment,
} from '../model/booking.schema';

/** One label set for booking codes in every app (C20); each app translates the `Message`. */
export const bookingStatusLabels: Readonly<Record<BookingStatus, Message>> = {
  HOLD: { key: 'Giữ chỗ' },
  CONFIRMED: { key: 'Đã xác nhận' },
  CHECKED_IN: { key: 'Đang ở' },
  CHECKED_OUT: { key: 'Đã trả phòng' },
  CANCELLED: { key: 'Đã hủy' },
  NO_SHOW: { key: 'Không đến' },
};

/** A booking room (reservation): `PENDING` is a room still due to arrive, the front desk's "due in". */
export const bookingRoomStatusLabels: Readonly<Record<BookingRoomStatus, Message>> = {
  PENDING: { key: 'Chờ nhận phòng' },
  IN_HOUSE: { key: 'Đang ở' },
  CHECKED_OUT: { key: 'Đã trả phòng' },
  CANCELLED: { key: 'Đã hủy' },
  NO_SHOW: { key: 'Không đến' },
};

/** Where a booking came from; `DIRECT` names the booking, never a bare "Trực tiếp" that also reads as "live". */
export const bookingSourceLabels: Readonly<Record<BookingSource, Message>> = {
  DIRECT: { key: 'Đặt trực tiếp' },
  WALKIN: { key: 'Khách vãng lai' },
  ZALO: { key: 'Zalo' },
  FB: { key: 'Facebook' },
  AGODA: { key: 'Agoda' },
  BOOKING_COM: { key: 'Booking.com' },
  WEBSITE: { key: 'Website' },
  OTA_OTHER: { key: 'OTA khác' },
};

/** R5-24: how a room is priced, named by each app; folio lines carry the room type only. */
export const ratePlanLabels: Readonly<Record<RatePlan, Message>> = {
  HOUR: { key: 'Theo giờ' },
  DAY: { key: 'Theo ngày' },
  OVERNIGHT: { key: 'Qua đêm' },
};

/**
 * R5-24: a span of minutes as people say it, `6 giờ 42 phút` rather than `402 phút`: whole hours alone, minutes alone
 * under an hour.
 */
export function minutesLabel(total: number): Message {
  const minutes = Math.max(0, Math.round(total));
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return { key: '{0} phút', values: [minutes] };
  if (minutes % 60 === 0) return { key: '{0} giờ', values: [hours] };
  return { key: '{0} giờ {1} phút', values: [hours, minutes % 60] };
}

/** The label of a code the server sent, or `undefined` for a code this client does not know yet (shown as sent). */
export function bookingCodeLabel<Code extends string>(
  labels: Readonly<Record<Code, Message>>,
  code: string,
): Message | undefined {
  return Object.hasOwn(labels, code) ? labels[code as Code] : undefined;
}

/** The guest a booking list row names, or whether that guest was deleted; the caller words a name that is merely absent. */
export type BookingGuestName = { name: string; erased?: undefined } | { name: null; erased: boolean };

/** The guest a booking detail names (booker or staying guest): the name, or whether the profile was deleted. */
export function bookingContactGuest(contact: { fullName: string | null; erased: boolean }): BookingGuestName {
  return contact.fullName ? { name: contact.fullName } : { name: null, erased: contact.erased };
}

/** The staying guest when the booking names one, otherwise the booker, as the booking lists show it. */
export function bookingSummaryGuest(
  booking: Pick<BookingSummary, 'bookerName' | 'stayingGuestName' | 'bookerErased' | 'stayingGuestErased'>,
): BookingGuestName {
  const name = booking.stayingGuestName || booking.bookerName;
  if (name) return { name };
  return { name: null, erased: !!(booking.stayingGuestErased || booking.bookerErased) };
}

/** What a tape chart bar says about its guest: a name and whose it is, or why there is none. */
export type TapeGuestLabel = { name: string; role: Message } | { name: null; missing: Message };

/**
 * C01: a bar is labelled by the room's primary guest, as the OPERA Room Diary and the Mews Timeline label a stay; the
 * booker stands in, marked as the booker, while nobody is registered in the room. A purged or never-entered name is
 * said as such and never replaced by someone else's; the caller keeps the booking code beside it.
 */
export function tapeGuestLabel(segment: Pick<TapeChartSegment, 'guestName' | 'guestNameSource'>): TapeGuestLabel {
  const source = segment.guestNameSource ?? (segment.guestName === null ? 'NONE' : 'BOOKER');
  if (segment.guestName !== null && (source === 'OCCUPANT' || source === 'BOOKER'))
    return { name: segment.guestName, role: source === 'OCCUPANT' ? { key: 'Khách ở phòng' } : { key: 'Người đặt' } };
  return {
    name: null,
    missing: source === 'ANONYMISED' ? erasedPersonLabel : { key: 'Chưa có tên khách' },
  };
}

/**
 * R7-11: the guest name on a one-night bar, too narrow for the whole name: the initials of the other words and the last
 * word, as "Đỗ Thanh Hà" reads "Đ.T. Hà" and "Lukas Fischer" "L. Fischer". A single word, or a name of more than four
 * words (a company booker), is kept as it is and cut by the bar; the full name stays in the tooltip.
 */
export function tapeShortName(name: string): string {
  const words = name.trim().split(/\s+/u);
  if (words.length < 2 || words.length > 4) return name.trim();
  const last = words.at(-1)!;
  const initials = words.slice(0, -1).map((word) => `${Array.from(word)[0]!.toLocaleUpperCase('vi')}.`);
  return `${initials.join('')} ${last}`;
}

/** R7-11: the booking code on a one-night bar, its running number after the last "-" ("BK26-0074" reads "#0074"). */
export function tapeShortCode(code: string): string {
  const number = code.slice(code.lastIndexOf('-') + 1);
  return number && number !== code ? `#${number}` : code;
}

/** Active rooms identify an ongoing booking; ended bookings retain their historical rooms. */
export function bookingRoomCodes(rooms: readonly { roomCode: string | null; status: string }[]): string[] {
  const active = rooms.filter((room) => room.status === 'PENDING' || room.status === 'IN_HOUSE');
  const historical = rooms.filter((room) => room.status !== 'CANCELLED');
  return [
    ...new Set(
      (active.length ? active : historical.length ? historical : rooms).flatMap((room) =>
        room.roomCode ? [room.roomCode] : [],
      ),
    ),
  ].sort();
}
