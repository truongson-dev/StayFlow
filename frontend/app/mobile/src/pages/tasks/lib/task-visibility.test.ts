import { describe, expect, it } from 'vitest';
import type { Task } from '@repo/entities/task';
import { isWaitingTask } from './task-visibility';

const task = (status: Task['status'], ownerStaffId: string | null = null) => ({ status, ownerStaffId }) as Task;
const canClaim = (value: Task) => value.status === 'broadcasted' && value.ownerStaffId === null;

describe('waiting work remains discoverable after a shift', () => {
  it('keeps fresh unclaimed broadcasts visible on the next shift', () => {
    expect(isWaitingTask(task('broadcasted'), canClaim)).toBe(true);
  });
  it('keeps unowned escalated work visible without granting self-claim', () => {
    const pending = task('escalated_to_reception');
    expect(isWaitingTask(pending, canClaim)).toBe(true);
    expect(canClaim(pending)).toBe(false);
  });
  it('does not include owned, completed or cancelled tasks', () => {
    for (const status of [
      'claimed',
      'force_assigned',
      'completed',
      'cancelled_by_guest',
      'cancelled_by_reception',
    ] as const)
      expect(isWaitingTask(task(status, 'another-staff'), canClaim)).toBe(false);
    expect(isWaitingTask(task('escalated_to_reception', 'another-staff'), canClaim)).toBe(false);
  });
  it('does not grant visibility to an ineligible broadcast', () => {
    expect(isWaitingTask(task('broadcasted'), () => false)).toBe(false);
  });
});
