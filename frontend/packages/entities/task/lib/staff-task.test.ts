import { expect, it } from 'vitest';
import { isStaffTaskInProgress, takesTasks } from './staff-task';

it('shows only the current staff active claims and assignments under Đang làm', () => {
  for (const status of ['claimed', 'force_assigned'] as const) {
    expect(isStaffTaskInProgress({ status, ownerStaffId: 'me' }, 'me')).toBe(true);
    expect(isStaffTaskInProgress({ status, ownerStaffId: 'other' }, 'me')).toBe(false);
  }
  for (const status of ['broadcasted', 'escalated_to_reception', 'completed', 'cancelled_by_guest'] as const) {
    expect(isStaffTaskInProgress({ status, ownerStaffId: 'me' }, 'me')).toBe(false);
  }
});

it('offers tasks only to housekeeping, the role every task category requires', () => {
  expect(takesTasks(['housekeeper'])).toBe(true);
  expect(takesTasks(['receptionist', 'housekeeper'])).toBe(true);
  expect(takesTasks(['accountant'])).toBe(false);
  expect(takesTasks(['receptionist', 'storekeeper'])).toBe(false);
});
