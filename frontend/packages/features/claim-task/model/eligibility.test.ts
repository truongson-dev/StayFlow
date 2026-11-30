import { expect, it } from 'vitest';
import { canClaimTask } from './eligibility';

it.each(['manual', 'checkout_inspection', 'housekeeping_inspection', 'checkout_housekeeping'])(
  'uses only the server claim decision for %s',
  (origin) => {
    const task = { origin, canClaim: true };
    expect(canClaimTask(task)).toBe(true);
    expect(canClaimTask({ ...task, canClaim: false })).toBe(false);
  },
);

it('does not offer a claim before task data is available', () => {
  expect(canClaimTask(undefined)).toBe(false);
  expect(canClaimTask(null)).toBe(false);
});
