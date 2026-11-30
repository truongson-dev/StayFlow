import { expect, it } from 'vitest';
import { isCheckoutInspectionTask, isStayoverHousekeepingTask } from './task-origin';

it('recognises only the checkout inspection origin', () => {
  expect(isCheckoutInspectionTask({ origin: 'checkout_inspection' })).toBe(true);
  for (const origin of ['manual', 'system', 'checkout', 'CHECKOUT_INSPECTION'])
    expect(isCheckoutInspectionTask({ origin })).toBe(false);
});

it('uses server occupancy classification for inspection and rework without inferring from origin', () => {
  for (const origin of ['housekeeping_inspection', 'housekeeping_rework']) {
    expect(isStayoverHousekeepingTask({ origin, stayoverHousekeeping: true })).toBe(true);
    expect(isStayoverHousekeepingTask({ origin, stayoverHousekeeping: false })).toBe(false);
    expect(isStayoverHousekeepingTask({ origin })).toBe(false);
  }
  expect(isStayoverHousekeepingTask({ origin: 'scheduled_housekeeping' })).toBe(true);
  expect(isStayoverHousekeepingTask({ origin: 'scheduled_housekeeping', stayoverHousekeeping: false })).toBe(false);
  expect(isStayoverHousekeepingTask({ origin: 'checkout_finalized' })).toBe(false);
});
