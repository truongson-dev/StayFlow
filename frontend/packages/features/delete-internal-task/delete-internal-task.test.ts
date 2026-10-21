import { expect, it } from 'vitest';
import type { Task } from '@repo/entities/task';
import type { MyAccess } from '@repo/entities/access';
import { canDeleteInternalTask } from './index';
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

it('allows reception to delete only unowned internal requests regardless of creator', () => {
  expect(canDeleteInternalTask(task, access)).toBe(true);
  expect(canDeleteInternalTask({ ...task, status: 'escalated_to_reception' }, access)).toBe(true);
  expect(canDeleteInternalTask({ ...task, status: 'claimed', ownerStaffId: 'staff' }, access)).toBe(false);
  expect(canDeleteInternalTask({ ...task, status: 'completed', ownerStaffId: 'staff' }, access)).toBe(false);
  expect(canDeleteInternalTask({ ...task, createdByStaffId: null, reservationId: 'guest' }, access)).toBe(false);
  expect(canDeleteInternalTask(task, { ...access, roleCodes: ['manager'] })).toBe(false);
  expect(canDeleteInternalTask(task, { ...access, permissionCodes: [] })).toBe(false);
});
