import { expect, it } from 'vitest';
import { bookingDepositTotal, roomDeposit } from './booking-deposit';

it('rounds a room half up in whole VND like the backend', () => {
  expect(roomDeposit(4_000_000, 25)).toBe(1_000_000);
  expect(roomDeposit(1_000_001, 25)).toBe(250_000);
  expect(roomDeposit(1_000_002, 25)).toBe(250_001);
  expect(roomDeposit(1_000_003, 25)).toBe(250_001);
  expect(roomDeposit(1_000_000, 0)).toBe(0);
  expect(roomDeposit(0, 25)).toBe(0);
});

it('adds the rooms up instead of taking a percent of their sum', () => {
  // 25% of each room is 0.5 and rounds up to 1: a percent of the sum would say 1.
  expect(bookingDepositTotal([{ roomTotal: 2 }, { roomTotal: 2 }], 25)).toBe(2);
  expect(bookingDepositTotal([{ roomTotal: 4_000_000 }, { roomTotal: 4_000_000 }, { roomTotal: 2_000_000 }], 25)).toBe(
    2_500_000,
  );
  expect(bookingDepositTotal([], 25)).toBe(0);
});
