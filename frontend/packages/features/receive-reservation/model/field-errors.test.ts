import { expect, it, vi } from 'vitest';
import { receiveReservationInputSchema } from '../index';
import { receiveReservationFieldErrors } from './field-errors';

const clear = {
  roomGone: false,
  checkOutAfterNow: true,
  overCapacity: false,
  earlyUndecided: false,
};
const request = { idempotencyKey: 'k', roomId: 'r1', checkOut: '2026-10-30T12:00:00+07:00' };

it('shows every refusal of the request on a dialog field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const empty = receiveReservationInputSchema.safeParse({ ...request, roomId: '', checkOut: '', people: [] });
  expect(receiveReservationFieldErrors({ ...clear, error: empty.error })).toEqual({
    roomId: { key: 'Chọn một phòng đang sẵn sàng để tiếp tục.' },
    checkOut: { key: 'Giờ trả phòng phải sau thời điểm hiện tại.' },
  });
  const declared = receiveReservationInputSchema.safeParse({ ...request, people: [{ identityId: 'i1' }] });
  expect(receiveReservationFieldErrors({ ...clear, error: declared.error })).toEqual({
    people: { key: 'Người ở đã khai báo trước phải được nhận cùng mã nhóm khai báo.' },
  });
  const person = receiveReservationInputSchema.safeParse({
    ...request,
    people: [
      { fullName: 'An', dateOfBirth: '1990-04-02', address: '12 Lý Thường Kiệt', ageGroup: 'ADULT' },
      { fullName: 'x'.repeat(121), dateOfBirth: '1990-04-02', address: '12 Lý Thường Kiệt', ageGroup: 'ADULT' },
    ],
  });
  expect(receiveReservationFieldErrors({ ...clear, error: person.error })).toEqual({});
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('leaves what is wrong with a typed person to that person’s own fields, without a list fallback', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const person = receiveReservationInputSchema.safeParse({
    ...request,
    people: [{ fullName: '', dateOfBirth: '', address: '', ageGroup: 'ADULT' }],
  });
  // The fields of the person word each problem: the dialog repeats none of them.
  expect(receiveReservationFieldErrors({ ...clear, error: person.error })).toEqual({});
  // Schema checks of editable person fields also belong to the block.
  expect(receiveReservationFieldErrors({ ...clear, error: person.error })).toEqual({});
  // The list of people is the dialog's own: the cap is said whatever the fields say.
  const many = receiveReservationInputSchema.safeParse({
    ...request,
    people: Array.from({ length: 21 }, () => ({ identityId: 'i' })),
    checkinGroupCode: 'G',
  });
  expect(receiveReservationFieldErrors({ ...clear, error: many.error })).toEqual({
    people: { key: 'Tối đa {0} người ở.', values: [20] },
  });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

it('adds what the schema cannot see, after its own refusal of the same field', () => {
  expect(
    receiveReservationFieldErrors({
      error: undefined,
      roomGone: true,
      checkOutAfterNow: false,
      overCapacity: true,
      earlyUndecided: true,
    }),
  ).toEqual({
    roomId: { key: 'Phòng đã chọn không còn sẵn sàng. Chọn phòng khác.' },
    checkOut: { key: 'Giờ trả phòng phải sau thời điểm hiện tại.' },
    people: { key: 'Số người vượt sức chứa của hạng phòng. Vui lòng chọn phòng phù hợp.' },
    earlySurcharge: { key: 'Chọn tính hoặc miễn phụ thu nhận phòng sớm.' },
  });
});

it('never falls back to a list error for a person schema refusal', () => {
  const result = receiveReservationInputSchema.safeParse({
    ...request,
    people: [
      {
        fullName: 'An',
        dateOfBirth: '1990-04-02',
        address: '12 Lý Thường Kiệt',
        ageGroup: 'ADULT',
        phone: '1'.repeat(21),
      },
    ],
  });
  expect(result.success).toBe(false);
  expect(receiveReservationFieldErrors({ ...clear, error: result.error })).not.toHaveProperty('people');
});
