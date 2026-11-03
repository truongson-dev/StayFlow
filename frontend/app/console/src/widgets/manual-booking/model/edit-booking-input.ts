import type { BookingDetail } from '@repo/entities/booking';
import { updateBookingInputSchema, type UpdateBookingInput } from '@repo/features/update-booking';
import { zonedDate, zonedTime } from '@repo/shared/lib';
import { draftStay, voucherCodeOf, type BookingDraft, type BookingDraftValues } from './booking-draft';

/**
 * What of a saved booking the form may change. A booking not yet in house changes in full (`all`); one in house
 * extends its check-out and edits its note (`check-out`), or only its note when its stays are managed in their own
 * screen (`note`).
 */
export type BookingEditScope = 'all' | 'check-out' | 'note';

export const bookingEditScope = (booking: Pick<BookingDetail, 'status'>, managedStays: boolean): BookingEditScope =>
  booking.status === 'HOLD' || booking.status === 'CONFIRMED' ? 'all' : managedStays ? 'note' : 'check-out';

/** What of the draft the PATCH is made from. */
export type EditDraft = Pick<
  BookingDraft,
  | 'start'
  | 'end'
  | 'startTime'
  | 'endTime'
  | 'source'
  | 'name'
  | 'phone'
  | 'email'
  | 'guestId'
  | 'bookingForOther'
  | 'stayingName'
  | 'stayingPhone'
  | 'rooms'
  | 'note'
  | 'appliedVoucher'
>;

/** The rooms a booking still holds: cancelled and no-show rows are no longer part of it. */
const liveRooms = (booking: BookingDetail) =>
  booking.rooms.filter((room) => room.status !== 'CANCELLED' && room.status !== 'NO_SHOW');

/** A saved booking as the form starts: the new-booking form's fields filled with what the booking holds. */
export function savedBookingValues(booking: BookingDetail, timeZone: string): BookingDraftValues {
  const forOther = booking.bookingForOther ?? false;
  return {
    start: zonedDate(booking.checkIn, timeZone),
    end: zonedDate(booking.checkOut, timeZone),
    source: booking.source,
    name: booking.booker.fullName ?? '',
    phone: booking.booker.phone ?? '',
    email: '',
    guestId: booking.booker.guestId,
    bookingForOther: forOther,
    stayingName: forOther ? (booking.stayingGuest?.fullName ?? '') : '',
    stayingPhone: forOther ? (booking.stayingGuest?.phone ?? '') : '',
    rooms: liveRooms(booking).map((room) => ({
      bookingRoomId: room.id,
      roomTypeId: room.roomTypeId,
      roomId: room.roomId ?? undefined,
      roomCode: room.roomCode,
      ratePlan: room.ratePlan,
    })),
    note: booking.note ?? '',
    voucher: voucherCodeOf(booking.voucherCode ?? ''),
    appliedVoucher: voucherCodeOf(booking.voucherCode ?? ''),
  };
}

/** The times of day a saved booking keeps until staff move them. */
export const savedBookingTimes = (booking: BookingDetail, timeZone: string) => ({
  startTime: () => zonedTime(booking.checkIn, timeZone),
  endTime: zonedTime(booking.checkOut, timeZone),
});

/** The typed person as the API takes them: the phone and email are optional and left out when blank. */
const contact = (fullName: string, phone: string, email?: string) => ({
  fullName: fullName.trim(),
  ...(phone.trim() ? { phone: phone.trim() } : {}),
  ...(email?.trim() ? { email: email.trim() } : {}),
});

/**
 * The PATCH of the changes the draft holds, nothing else: an omitted field keeps its value, so a field the booking
 * cannot change (everything but the check-out and the note once the guest is in house) is never sent.
 */
export function editBookingInput(
  booking: BookingDetail,
  draft: EditDraft,
  scope: BookingEditScope,
  timeZone: string,
): UpdateBookingInput {
  const saved = savedBookingValues(booking, timeZone);
  const { checkIn, checkOut } = draftStay(draft, timeZone);
  const movedCheckIn = draft.start !== saved.start || draft.startTime !== zonedTime(booking.checkIn, timeZone);
  const movedCheckOut = draft.end !== saved.end || draft.endTime !== zonedTime(booking.checkOut, timeZone);
  const roomsChanged =
    draft.rooms.length !== saved.rooms.length ||
    draft.rooms.some((room) => {
      const old = saved.rooms.find((item) => item.bookingRoomId === room.bookingRoomId);
      return old?.roomTypeId !== room.roomTypeId || old?.ratePlan !== room.ratePlan;
    });
  const stayingChanged =
    draft.bookingForOther !== saved.bookingForOther ||
    (draft.bookingForOther && (draft.stayingName !== saved.stayingName || draft.stayingPhone !== saved.stayingPhone));
  return {
    bookingId: booking.id,
    version: booking.version,
    ...(scope !== 'note' && movedCheckOut ? { checkOut } : {}),
    ...(draft.note !== saved.note ? { note: draft.note.trim() || null } : {}),
    ...(scope === 'all'
      ? {
          ...(movedCheckIn ? { checkIn } : {}),
          ...(draft.source !== saved.source ? { source: draft.source } : {}),
          ...(draft.appliedVoucher !== saved.appliedVoucher ? { voucherCode: draft.appliedVoucher || null } : {}),
          ...(roomsChanged
            ? {
                rooms: draft.rooms.map(({ bookingRoomId, roomTypeId, roomId, ratePlan }) => ({
                  bookingRoomId,
                  roomTypeId,
                  roomId,
                  ratePlan,
                })),
              }
            : {}),
          ...(draft.guestId !== saved.guestId
            ? draft.guestId
              ? { bookerGuestId: draft.guestId }
              : { booker: contact(draft.name, draft.phone, draft.email) }
            : {}),
          ...(stayingChanged
            ? {
                bookingForOther: draft.bookingForOther,
                ...(draft.bookingForOther ? { stayingGuest: contact(draft.stayingName, draft.stayingPhone) } : {}),
              }
            : {}),
        }
      : {}),
  };
}

/**
 * Checks the PATCH against its schema. Its stay order is checked against the draft's whole stay, so a check-out moved
 * before the saved check-in is refused although only the check-out is sent. The result carries the PATCH itself.
 */
export function parseEditBooking(
  input: UpdateBookingInput,
  draft: EditDraft,
  scope: BookingEditScope,
  timeZone: string,
) {
  if (scope === 'note') return updateBookingInputSchema.safeParse(input);
  const { checkIn, checkOut } = draftStay(draft, timeZone);
  const checked = updateBookingInputSchema.safeParse({ ...input, checkIn, checkOut });
  return checked.success ? updateBookingInputSchema.safeParse(input) : checked;
}
