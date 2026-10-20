import { expect, it } from 'vitest';
import { isWithinShiftEndingLead, SHIFT_ENDING_LEAD_MS } from './use-shift-ending-lead';

it('warns 15 minutes before a work shift ends, matching the backend task-holder warning', () => {
  expect(SHIFT_ENDING_LEAD_MS).toBe(15 * 60_000);
  expect(isWithinShiftEndingLead(SHIFT_ENDING_LEAD_MS)).toBe(true);
  expect(isWithinShiftEndingLead(0)).toBe(true);
  expect(isWithinShiftEndingLead(SHIFT_ENDING_LEAD_MS + 1)).toBe(false);
});
