import { expect, it } from 'vitest';
import { cashShiftIdFromPath, cashShiftPath, cashShiftsPath, debtIdFromPath, debtPath } from './finance-navigation';

it('puts the record id in the route and the hotel in the query', () => {
  expect(debtPath('debt/1', 'hotel a')).toBe('/hotel/finance/debts/debt%2F1?accommodationId=hotel+a');
  expect(cashShiftPath('shift', 'hotel')).toBe('/hotel/finance/cash-shifts/shift?accommodationId=hotel');
  expect(cashShiftsPath('hotel')).toBe('/hotel/finance/cash-shifts?accommodationId=hotel');
});
it('reads the record id back from the route path', () => {
  expect(debtIdFromPath('/hotel/finance/debts/debt%2F1')).toBe('debt/1');
  expect(cashShiftIdFromPath('/hotel/finance/cash-shifts/shift')).toBe('shift');
});
it.each(['/hotel/finance', '/hotel/finance/debts', '/hotel/finance/debts/', '/hotel/finance/debts/%xx'])(
  'reads no debt id from %s',
  (path) => expect(debtIdFromPath(path)).toBeUndefined(),
);
it('does not mistake one finance record for the other', () => {
  expect(cashShiftIdFromPath('/hotel/finance/debts/debt')).toBeUndefined();
  expect(debtIdFromPath('/hotel/finance/cash-shifts/shift')).toBeUndefined();
});
