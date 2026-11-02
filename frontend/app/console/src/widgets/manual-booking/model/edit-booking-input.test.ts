import { describe, expect, it } from 'vitest';
import type { BookingDetail } from '@repo/entities/booking';
import {
  bookingEditScope,
  editBookingInput,
  parseEditBooking,
  savedBookingTimes,
  savedBookingValues,
  type EditDraft,
} from './edit-booking-input';

const TZ = 'Asia/Ho_Chi_Minh';
const booking = (patch: Partial<BookingDetail> = {}) =>
  ({
    id: 'b-1',
    code: 'BK000123',
    version: 7,
    status: 'CONFIRMED',
    source: 'DIRECT',
    booker: { guestId: 'g-1', fullName: 'Nguyễn An', phone: '0900000001' },
    bookingForOther: false,
    stayingGuest: null,
    checkIn: '2026-11-10T07:00:00Z',
    checkOut: '2026-11-12T05:00:00Z',
    voucherCode: null,
    note: null,
    rooms: [
      { id: 'br-1', roomTypeId: 'rt-1', roomId: 'room-101', roomCode: '101', ratePlan: 'DAY', status: 'PENDING' },
      { id: 'br-2', roomTypeId: 'rt-2', roomId: null, roomCode: null, ratePlan: 'HOUR', status: 'PENDING' },
      { id: 'br-3', roomTypeId: 'rt-1', roomId: 'room-102', roomCode: '102', ratePlan: 'DAY', status: 'CANCELLED' },
    ],
    ...patch,
  }) as unknown as BookingDetail;

/** The draft the edit form starts from, with the changes of one test. */
const draftOf = (saved: BookingDetail, patch: Partial<EditDraft> = {}): EditDraft => {
  const { rooms, ...values } = savedBookingValues(saved, TZ);
  return {
    ...values,
    startTime: savedBookingTimes(saved, TZ).startTime(),
    endTime: savedBookingTimes(saved, TZ).endTime,
    rooms: rooms.map((room) => ({ ...room, key: room.bookingRoomId ?? '' })),
    ...patch,
  };
};
const patchOf = (saved: BookingDetail, patch: Partial<EditDraft>, scope = bookingEditScope(saved, true)) =>
  editBookingInput(saved, draftOf(saved, patch), scope, TZ);

describe('what the edit form sends', () => {
  it('sends only the version when nothing changed', () => {
    expect(patchOf(booking(), {})).toEqual({ bookingId: 'b-1', version: 7 });
  });

  it('lists the rooms the booking still holds and leaves cancelled rows out', () => {
    expect(savedBookingValues(booking(), TZ).rooms.map((room) => room.bookingRoomId)).toEqual(['br-1', 'br-2']);
  });

  it('sends a moved check-in and check-out as hotel-local instants', () => {
    expect(
      patchOf(booking(), { start: '2026-11-11', startTime: '15:30', end: '2026-11-13', endTime: '11:00' }),
    ).toEqual({
      bookingId: 'b-1',
      version: 7,
      checkIn: '2026-11-11T15:30:00+07:00',
      checkOut: '2026-11-13T11:00:00+07:00',
    });
  });

  it('sends the note, clearing it with null, and the source', () => {
    expect(patchOf(booking(), { note: ' Tầng cao ', source: 'ZALO' })).toMatchObject({
      note: 'Tầng cao',
      source: 'ZALO',
    });
    expect(patchOf(booking({ note: 'Cũ' }), { note: '' })).toMatchObject({ note: null });
  });

  it('sends the applied voucher, and null once it is removed', () => {
    expect(patchOf(booking(), { appliedVoucher: 'SUMMER' })).toMatchObject({ voucherCode: 'SUMMER' });
    expect(patchOf(booking({ voucherCode: 'summer' }), { appliedVoucher: 'SUMMER' })).not.toHaveProperty('voucherCode');
    expect(patchOf(booking({ voucherCode: 'SUMMER' }), { appliedVoucher: '' })).toMatchObject({ voucherCode: null });
  });

  it('sends the full room list when a room type or plan changes, with the room each row holds', () => {
    const saved = booking();
    const draft = draftOf(saved);
    const rooms = draft.rooms.map((room) =>
      room.bookingRoomId === 'br-2' ? { ...room, roomTypeId: 'rt-9', roomId: undefined, roomCode: null } : room,
    );
    expect(editBookingInput(saved, { ...draft, rooms }, 'all', TZ).rooms).toEqual([
      { bookingRoomId: 'br-1', roomTypeId: 'rt-1', roomId: 'room-101', ratePlan: 'DAY' },
      { bookingRoomId: 'br-2', roomTypeId: 'rt-9', roomId: undefined, ratePlan: 'HOUR' },
    ]);
  });

  it('sends the booker as a saved guest or as a typed person, only when the booker changed', () => {
    expect(patchOf(booking(), { guestId: 'g-2', name: 'Trần Bình' })).toMatchObject({ bookerGuestId: 'g-2' });
    const typed = patchOf(booking(), { guestId: '', name: ' Trần Bình ', phone: '0911111111', email: '' });
    expect(typed).toMatchObject({ booker: { fullName: 'Trần Bình', phone: '0911111111' } });
    expect(typed).not.toHaveProperty('bookerGuestId');
    expect(typed.booker).not.toHaveProperty('email');
    expect(patchOf(booking(), { name: 'Sửa tên hiển thị' })).not.toHaveProperty('booker');
  });

  it('sends the staying guest when booking for another person is toggled or the person changes', () => {
    expect(
      patchOf(booking(), { bookingForOther: true, stayingName: 'Lê Cường', stayingPhone: '0922222222' }),
    ).toMatchObject({ bookingForOther: true, stayingGuest: { fullName: 'Lê Cường', phone: '0922222222' } });
    const other = booking({
      bookingForOther: true,
      stayingGuest: { guestId: 'g-3', fullName: 'Lê Cường', phone: '0922222222', erased: false },
    });
    expect(patchOf(other, {})).not.toHaveProperty('stayingGuest');
    expect(patchOf(other, { stayingName: 'Lê Cường B' })).toMatchObject({ stayingGuest: { fullName: 'Lê Cường B' } });
    const back = patchOf(other, { bookingForOther: false });
    expect(back).toMatchObject({ bookingForOther: false });
    expect(back).not.toHaveProperty('stayingGuest');
  });
});

describe('a guest who already checked in', () => {
  const inHouse = booking({ status: 'CHECKED_IN' });
  const changed = {
    start: '2026-11-11',
    end: '2026-11-14',
    endTime: '12:00',
    note: 'Gia hạn',
    source: 'ZALO' as const,
    appliedVoucher: 'SUMMER',
    guestId: 'g-2',
    name: 'Khác',
    bookingForOther: true,
    stayingName: 'Ai đó',
  };

  it('picks what may change: the whole booking before arrival, the check-out and note in house', () => {
    expect(bookingEditScope(booking({ status: 'HOLD' }), true)).toBe('all');
    expect(bookingEditScope(booking(), false)).toBe('all');
    expect(bookingEditScope(inHouse, false)).toBe('check-out');
    expect(bookingEditScope(inHouse, true)).toBe('note');
  });

  it('sends only the extended check-out and the note when the stays are not managed elsewhere', () => {
    expect(patchOf(inHouse, changed, 'check-out')).toEqual({
      bookingId: 'b-1',
      version: 7,
      checkOut: '2026-11-14T12:00:00+07:00',
      note: 'Gia hạn',
    });
  });

  it('sends only the note when the stays are managed in their own screen', () => {
    expect(patchOf(inHouse, changed, 'note')).toEqual({ bookingId: 'b-1', version: 7, note: 'Gia hạn' });
  });
});

describe('checking the PATCH', () => {
  it('refuses a check-out before the saved check-in although only the check-out is sent', () => {
    const saved = booking();
    const draft = draftOf(saved, { end: '2026-11-09' });
    const result = parseEditBooking(editBookingInput(saved, draft, 'all', TZ), draft, 'all', TZ);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['checkOut']);
  });

  it('accepts a valid edit and returns the PATCH without the unchanged check-in', () => {
    const saved = booking();
    const draft = draftOf(saved, { end: '2026-11-13' });
    const result = parseEditBooking(editBookingInput(saved, draft, 'all', TZ), draft, 'all', TZ);
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty('checkIn');
  });

  it('refuses a typed booker without a name', () => {
    const saved = booking();
    const draft = draftOf(saved, { guestId: '', name: ' ', phone: '' });
    const result = parseEditBooking(editBookingInput(saved, draft, 'all', TZ), draft, 'all', TZ);
    expect(result.error?.issues[0]?.path[0]).toBe('booker');
  });
});
