import { expect, it } from 'vitest';
import {
  createTaskRecipientTracker,
  currentTaskReceipt,
  isTaskReceipt,
  taskHandoverReason,
  taskReleaseTrigger,
} from './task-handover';

const step = (action: string, actorStaffId: string | null, details: Record<string, string> = {}) => ({
  action,
  actorStaffId,
  details,
});
// Chronological: A claims, reception hands it to B, B releases it at shift end, reception assigns it to C.
const history = [
  step('created', 'reception'),
  step('claim', 'maid-a'),
  step('reassign', 'reception', { fromStaffId: 'maid-a', toStaffId: 'maid-b', reason: 'A về sớm' }),
  step('release', 'maid-b', { fromStaffId: 'maid-b', trigger: 'shift_ending' }),
  step('assign', 'reception'),
];

it('counts claims, assignments and reassignments as receipts', () => {
  expect(history.filter(isTaskReceipt).map((item) => item.action)).toEqual(['claim', 'reassign', 'assign']);
});

it('reads the receipt behind the current holder, and none after a release', () => {
  expect(currentTaskReceipt(history)).toBe(history[4]);
  expect(currentTaskReceipt(history.slice(0, 3))).toBe(history[2]);
  expect(currentTaskReceipt(history.slice(0, 4))).toBeNull();
  expect(currentTaskReceipt(history.slice(0, 1))).toBeNull();
});

it('names each recipient walking newest first, including an assignee the step does not record', () => {
  const recipient = createTaskRecipientTracker('maid-c');
  expect([...history].reverse().map((item) => recipient(item))).toEqual(['maid-c', null, 'maid-b', 'maid-a', null]);
  // An assignee who later released the task is named by that release.
  const released = createTaskRecipientTracker(null);
  expect(
    [step('release', null, { fromStaffId: 'maid-d', trigger: 'shift_ended' }), step('assign', 'reception')].map(
      (item) => released(item),
    ),
  ).toEqual([null, 'maid-d']);
});

it('reads the hand-over reason and release trigger only from hand-over steps', () => {
  expect(history.map(taskHandoverReason)).toEqual([null, null, 'A về sớm', null, null]);
  expect(taskHandoverReason(step('complete', 'maid-a', { reason: 'x' }))).toBeNull();
  // Reception's reason for closing a guest request shows; a checkout code another withdrawal records does not.
  expect(taskHandoverReason(step('withdraw', 'reception', { trigger: 'dispatcher', reason: 'Hết đá' }))).toBe('Hết đá');
  expect(taskHandoverReason(step('withdraw', 'reception', { reason: 'checkout_cancelled' }))).toBeNull();
  expect(history.map(taskReleaseTrigger)).toEqual([null, null, null, 'shift_ending', null]);
  expect(taskReleaseTrigger(step('release', null, { trigger: 'later' }))).toBeNull();
});
