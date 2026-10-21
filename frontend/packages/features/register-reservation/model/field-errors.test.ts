import { describe, expect, it } from 'vitest';
import {
  registerReservationFieldErrors,
  reservationExpiryFieldErrors,
  reservationLookupFieldErrors,
} from './field-errors';

const now = Date.parse('2026-10-29T10:00:00+07:00');

describe('register reservation field errors', () => {
  it('accepts a room and a future end', () => {
    expect(registerReservationFieldErrors({ roomId: 'r1', expiresAt: '2026-10-30T12:00:00+07:00', now })).toEqual({});
  });

  it('asks for the room and a complete end', () => {
    expect(Object.keys(registerReservationFieldErrors({ roomId: '', expiresAt: null, now }))).toEqual([
      'roomId',
      'expiresAt',
    ]);
  });

  it('refuses an end that is not in the future', () => {
    expect(reservationExpiryFieldErrors('2026-10-29T10:00:00+07:00', now).expiresAt).toEqual({
      key: 'Thời điểm kết thúc phải sau thời điểm hiện tại.',
    });
  });

  it('needs a code to look a stay up', () => {
    expect(reservationLookupFieldErrors(' ').code).toBeDefined();
    expect(reservationLookupFieldErrors('AB12')).toEqual({});
  });
});
