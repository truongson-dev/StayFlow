import { expect, it } from 'vitest';
import { canDispatchReceptionTask } from './reception-assignment';
const actor = { type: 'STAFF' as const, roleCodes: ['receptionist'], permissionCodes: ['task.task.assign'] };
it('only offers desk assignment for an unheld, non-deferred escalation and a permitted dispatcher', () => {
  const task = { status: 'escalated_to_reception' as const, ownerStaffId: null };
  expect(canDispatchReceptionTask(actor, task)).toBe(true);
  for (const status of ['broadcasted', 'claimed', 'force_assigned', 'completed'] as const)
    expect(canDispatchReceptionTask(actor, { ...task, status })).toBe(false);
  expect(canDispatchReceptionTask(actor, { ...task, ownerStaffId: 'staff' })).toBe(false);
  expect(canDispatchReceptionTask(actor, { ...task, deferredUntil: '2026-10-24T08:00:00Z' })).toBe(false);
  expect(canDispatchReceptionTask({ ...actor, permissionCodes: [] }, task)).toBe(false);
});
