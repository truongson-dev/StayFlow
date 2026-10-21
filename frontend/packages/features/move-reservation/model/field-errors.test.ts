import { expect, it } from 'vitest';
import { moveReservationFieldErrors } from './field-errors';

it('accepts a ready target room with a reason', () => {
  expect(moveReservationFieldErrors({ roomId: 'room', targetAvailable: true, reason: 'Hỏng điều hòa' })).toEqual({});
});

it('explains the room and the reason in field order', () => {
  const errors = moveReservationFieldErrors({ roomId: '', targetAvailable: false, reason: '' });
  expect(errors).toEqual({ roomId: { key: 'Chọn phòng chuyển đến.' }, reason: { key: 'Nhập lý do đổi phòng.' } });
  expect(moveReservationFieldErrors({ roomId: 'room', targetAvailable: false, reason: 'x'.repeat(501) })).toEqual({
    roomId: { key: 'Phòng đã chọn không còn sẵn sàng. Chọn phòng khác.' },
    reason: { key: 'Lý do đổi phòng tối đa 500 ký tự.' },
  });
});
