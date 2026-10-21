import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { bookingStayGuest, takenBookerPhone, withExistingBooker, withoutBookerPhone } from './booker';

const taken = (params?: Record<string, string>) =>
  new ApiRequestError({ kind: 'http', status: 409, message: 'taken', code: 'GUEST_PROFILE_PHONE_TAKEN', params });

describe('a typed booker whose phone another guest holds', () => {
  it('names only the existing profile from the 409', () => {
    expect(takenBookerPhone(taken({ field: 'booker.phone', guestId: 'g-1', guestName: 'Nguyen Thi Lan' }))).toEqual({
      guestId: 'g-1',
      guestName: 'Nguyen Thi Lan',
    });
  });

  it('does not replace the booker for an intended guest phone conflict', () => {
    expect(
      takenBookerPhone(taken({ field: 'stayingGuest.phone', guestId: 'g-2', guestName: 'Other Guest' })),
    ).toBeNull();
  });

  it('ignores other errors and incomplete params', () => {
    expect(takenBookerPhone(taken({ guestName: 'Nguyen Thi Lan' }))).toBeNull();
    expect(takenBookerPhone(taken())).toBeNull();
    expect(
      takenBookerPhone(
        new ApiRequestError({ kind: 'http', status: 409, message: 'x', code: 'GUEST_DUPLICATE_IDENTITY' }),
      ),
    ).toBeNull();
    expect(takenBookerPhone(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBeNull();
    expect(takenBookerPhone(new Error('GUEST_PROFILE_PHONE_TAKEN'))).toBeNull();
  });

  it('re-submits the same request with the existing guest as booker', () => {
    const input = { checkOut: '2026-10-04T05:00:00Z', booker: { fullName: 'Tran Van Binh', phone: '0911111111' } };
    expect(withExistingBooker(input, 'g-1')).toEqual({ checkOut: '2026-10-04T05:00:00Z', bookerGuestId: 'g-1' });
    expect(withExistingBooker({ bookerGuestId: 'g-0', note: 'x' }, 'g-1')).toEqual({ bookerGuestId: 'g-1', note: 'x' });
  });

  it('takes an edit of a booking as well: only the booker is replaced, the rest of the edit stays', () => {
    const edit = {
      bookingId: 'b-1',
      version: 7,
      note: 'x',
      booker: { fullName: 'Tran Van Binh', phone: '0911111111' },
    };
    expect(withExistingBooker(edit, 'g-1')).toEqual({ bookingId: 'b-1', version: 7, note: 'x', bookerGuestId: 'g-1' });
  });

  it('can keep the typed booker without the phone', () => {
    const input = { rooms: [], booker: { fullName: 'Tran Van Binh', phone: '0911111111', email: 'b@example.test' } };
    expect(withoutBookerPhone(input)).toEqual({
      rooms: [],
      booker: { fullName: 'Tran Van Binh', email: 'b@example.test' },
    });
    expect(withoutBookerPhone({ bookerGuestId: 'g-1' })).toEqual({ bookerGuestId: 'g-1' });
  });
});

describe('the Người lưu trú of a booking', () => {
  const booker = { guestId: 'b', fullName: 'Nguyễn An', erased: false };
  const stayingGuest = { guestId: 's', fullName: 'Trần Bình', erased: false };

  it('is the staying guest of a booking made for someone else, otherwise the booker', () => {
    expect(bookingStayGuest({ booker })).toBe(booker);
    expect(bookingStayGuest({ booker, stayingGuest: null })).toBe(booker);
    expect(bookingStayGuest({ booker, stayingGuest })).toBe(stayingGuest);
  });
});
