import { expect, it } from 'vitest';
import { canAssignTask, canReassignTask, canReleaseTask } from './eligibility';
import type { Task } from '@repo/entities/task';
const actor = { type: 'STAFF', roleCodes: ['receptionist'], permissionCodes: ['task.task.assign'] };
const task = { status: 'escalated_to_reception' as const, ownerStaffId: null };
it('requires a staff receptionist or manager with explicit assignment permission', () => {
  expect(canAssignTask(actor, task)).toBe(true);
  expect(canAssignTask({ ...actor, roleCodes: ['manager'] }, task)).toBe(true);
  expect(canAssignTask({ ...actor, type: 'OWNER' }, task)).toBe(false);
  expect(canAssignTask({ ...actor, roleCodes: ['housekeeper'] }, task)).toBe(false);
  expect(canAssignTask({ ...actor, permissionCodes: [] }, task)).toBe(false);
  expect(canAssignTask(undefined, task)).toBe(false);
  expect(canAssignTask(actor, undefined)).toBe(false);
});
it('dispatches a task still offered to the pool, before its escalation', () => {
  expect(canAssignTask(actor, { ...task, status: 'broadcasted' })).toBe(true);
});
it.each([
  'claimed',
  'force_assigned',
  'completed',
  'cancelled_by_guest',
  'cancelled_by_reception',
] satisfies Task['status'][])('excludes %s tasks', (status) => {
  expect(canAssignTask(actor, { ...task, status })).toBe(false);
});
it('excludes an open task that already has an owner', () => {
  expect(canAssignTask(actor, { ...task, ownerStaffId: 'staff' })).toBe(false);
  expect(canAssignTask(actor, { status: 'broadcasted', ownerStaffId: 'staff' })).toBe(false);
});

const dispatcher = { type: 'STAFF', roleCodes: ['manager'], permissionCodes: ['task.task.assign'] };
const held = { status: 'claimed' as const, ownerStaffId: 'maid' };
it.each([canReassignTask, canReleaseTask])(
  'lets a receptionist or manager with assignment rights hand over a held task',
  (can) => {
    expect(can(actor, held)).toBe(true);
    expect(can(dispatcher, held)).toBe(true);
    expect(can(dispatcher, { ...held, status: 'force_assigned' })).toBe(true);
    expect(can({ ...dispatcher, roleCodes: ['housekeeper'] }, held)).toBe(false);
    expect(can({ ...dispatcher, permissionCodes: [] }, held)).toBe(false);
    expect(can({ ...dispatcher, type: 'OWNER' }, held)).toBe(false);
    expect(can(undefined, held)).toBe(false);
    expect(can(dispatcher, undefined)).toBe(false);
    expect(can(dispatcher, { ...held, ownerStaffId: null })).toBe(false);
  },
);
it.each(['broadcasted', 'escalated_to_reception', 'completed', 'cancelled_by_reception'] satisfies Task['status'][])(
  'keeps %s tasks out of hand-over',
  (status) => {
    expect(canReassignTask(dispatcher, { ...held, status })).toBe(false);
    expect(canReleaseTask(dispatcher, { ...held, status })).toBe(false);
  },
);

it('blocks dispatch and handover during a deferral but permits returning work at shift end', () => {
  const deferredUntil = '2026-10-10T10:00:00Z';
  expect(canAssignTask(actor, { ...task, deferredUntil })).toBe(false);
  expect(canReassignTask(actor, { ...held, deferredUntil })).toBe(false);
  const paused = { ...held, deferredUntil };
  expect(canReleaseTask(actor, paused)).toBe(true);
});
