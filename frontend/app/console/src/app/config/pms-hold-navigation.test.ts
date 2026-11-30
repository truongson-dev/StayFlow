import { expect, it } from 'vitest';
import { cashShiftPath, debtPath } from './finance-navigation';
import { financeHoldPath, holdPermission } from './pms-hold-navigation';

it('maps a finance hold target to its screen inside the hotel', () => {
  expect(financeHoldPath({ kind: 'debt', id: 'd' }, 'h')).toBe(debtPath('d', 'h'));
  expect(financeHoldPath({ kind: 'cash-shift', id: 's' }, 'h')).toBe(cashShiftPath('s', 'h'));
});
it('asks for the right to read the record each hold opens', () => {
  expect(holdPermission({ kind: 'booking', id: 'b' })).toBe('booking.booking.read');
  expect(holdPermission({ kind: 'reservation', id: 'r' })).toBe('reservation.reservation.read');
  expect(holdPermission({ kind: 'debt', id: 'd' })).toBe('finance.debt.read');
  expect(holdPermission({ kind: 'cash-shift', id: 's' })).toBe('finance.cash_shift.read');
});
