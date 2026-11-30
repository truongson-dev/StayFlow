import { expect, it } from 'vitest';
import type { Task } from '@repo/entities/task';
import type { MyAccess } from '@repo/entities/access';
import { canEditInternalTask, editInternalTaskSchema } from './index';
const task: Task = {
  canClaim: false,
  id: 'task',
  accommodationId: 'hotel',
  roomId: 'room',
  reservationId: null,
  category: 'house-keeping',
  content: 'Clean',
  status: 'broadcasted',
  createdByStaffId: 'another-receptionist',
  origin: 'manual',
  ownerStaffId: null,
  createdAt: '2026-09-12T00:00:00Z',
  updatedAt: '2026-09-12T00:00:00Z',
};
const access: MyAccess = {
  type: 'STAFF',
  id: 'receptionist',
  accommodationId: 'hotel',
  revision: 1,
  roleCodes: ['receptionist'],
  permissionCodes: ['task.task.create'],
  delegatablePermissionCodes: [],
};

it('permits another receptionist to edit received internal requests but not guest system or terminal tasks', () => {
  expect(canEditInternalTask(task, access)).toBe(true);
  expect(canEditInternalTask({ ...task, ownerStaffId: 'housekeeper', status: 'claimed' }, access)).toBe(true);
  for (const other of [
    { ...task, reservationId: 'guest', createdByStaffId: null },
    { ...task, origin: 'system' },
    { ...task, status: 'completed' as const },
  ])
    expect(canEditInternalTask(other, access)).toBe(false);
  expect(canEditInternalTask(task, { ...access, roleCodes: ['housekeeper'] })).toBe(false);
  expect(canEditInternalTask(task, { ...access, permissionCodes: [] })).toBe(false);
});
it('rejects high level data in edit input and requires a concurrency snapshot', () => {
  const input = { content: 'Updated', expectedUpdatedAt: task.updatedAt, retainedAttachmentIds: ['file'] };
  expect(editInternalTaskSchema.safeParse(input).success).toBe(true);
  for (const key of ['category', 'roomId', 'ownerStaffId', 'createdByStaffId', 'status'])
    expect(editInternalTaskSchema.safeParse({ ...input, [key]: 'other' }).success).toBe(false);
  expect(editInternalTaskSchema.safeParse({ ...input, content: ' ' }).success).toBe(false);
  expect(editInternalTaskSchema.safeParse({ ...input, expectedUpdatedAt: undefined }).success).toBe(false);
});
