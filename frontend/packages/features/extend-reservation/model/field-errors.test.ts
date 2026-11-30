import { expect, it } from 'vitest';
import { extendReservationFieldErrors } from './field-errors';

const base = {
  reservationId: 'stay',
  currentCheckOut: '2026-10-30T05:00:00Z',
  now: '2026-10-29T05:00:00Z',
};

it('accepts a new check-out after the current one and after now', () => {
  expect(extendReservationFieldErrors({ ...base, checkOut: '2026-10-31T05:00:00Z' })).toEqual({});
});

it('asks for a complete instant, then for one later than the current check-out and now', () => {
  expect(extendReservationFieldErrors({ ...base, checkOut: '' })).toEqual({
    checkOut: { key: 'Chọn ngày và giờ trả phòng mới.' },
  });
  for (const checkOut of ['2026-10-30T05:00:00Z', '2026-10-29T06:00:00Z'])
    expect(extendReservationFieldErrors({ ...base, checkOut })).toEqual({
      checkOut: { key: 'Giờ trả phòng mới phải sau giờ trả phòng hiện tại và sau thời điểm này.' },
    });
  expect(
    extendReservationFieldErrors({
      ...base,
      currentCheckOut: '2026-10-28T05:00:00Z',
      checkOut: '2026-10-29T04:00:00Z',
    }),
  ).toEqual({ checkOut: { key: 'Giờ trả phòng mới phải sau giờ trả phòng hiện tại và sau thời điểm này.' } });
});
