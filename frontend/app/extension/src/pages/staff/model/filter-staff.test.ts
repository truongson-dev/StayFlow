import { expect, it } from 'vitest';
import type { Task } from '@repo/entities/task';
import { defaultStaffFilters, dispatchStaffStatus, filterDispatchStaff } from './filter-staff';

const people = Array.from({ length: 7 }, (_, i) => ({
  id: `staff-${i}`,
  name: i === 6 ? 'Ánh Đào' : `Staff ${i}`,
  roleCodes: ['housekeeper' as const],
  onDuty: i !== 5,
}));
const task = (owner: number, status: Task['status']): Task => ({
  canClaim: false,
  id: `${owner}-${status}`,
  accommodationId: 'a',
  roomId: null,
  reservationId: null,
  category: 'supplies',
  content: 'Request',
  status,
  createdByStaffId: null,
  origin: 'manual',
  ownerStaffId: `staff-${owner}`,
  createdAt: '2026-09-12T00:00:00Z',
  updatedAt: '2026-09-12T00:00:00Z',
});
const tasks = [
  task(0, 'completed'),
  task(1, 'claimed'),
  task(2, 'force_assigned'),
  task(6, 'claimed'),
  task(6, 'force_assigned'),
];

it('filters the whole roster including people beyond page one and both active states', () => {
  expect(
    filterDispatchStaff(people, tasks, { ...defaultStaffFilters, staffStatus: 'busy' }, '').map((p) => p.id),
  ).toEqual(['staff-1', 'staff-2', 'staff-6']);
  expect(
    filterDispatchStaff(people, tasks, { ...defaultStaffFilters, staffStatus: 'ready' }, '').map((p) => p.id),
  ).toEqual(['staff-0', 'staff-3', 'staff-4']);
  expect(filterDispatchStaff(people, tasks, { ...defaultStaffFilters, staffStatus: 'all' }, '')).toEqual(people);
});
it('never interprets unavailable tasks as ready and preserves the caller role subset', () => {
  expect(filterDispatchStaff(people, undefined, { ...defaultStaffFilters, staffStatus: 'ready' }, '')).toEqual([]);
  expect(filterDispatchStaff(people, undefined, { ...defaultStaffFilters, staffStatus: 'all' }, '')).toEqual(people);
  expect(filterDispatchStaff(people, undefined, { ...defaultStaffFilters, staffStatus: 'busy' }, '')).toEqual([]);
  expect(filterDispatchStaff([people[2]!], tasks, { ...defaultStaffFilters, staffStatus: 'busy' }, '')).toEqual([
    people[2],
  ]);
  expect(filterDispatchStaff([], tasks, { ...defaultStaffFilters, staffStatus: 'all' }, '')).toEqual([]);
});

it('lists housekeeping only and never offers staff who take no tasks as ready or busy (Low 11)', () => {
  const accountant = { id: 'staff-1', name: 'Kế toán', roleCodes: ['accountant' as const], onDuty: true };
  expect(dispatchStaffStatus(accountant, tasks)).toBe('on-duty');
  expect(dispatchStaffStatus(accountant, undefined)).toBe('on-duty');
  expect(dispatchStaffStatus({ ...accountant, onDuty: false }, tasks)).toBe('off-duty');
  expect(filterDispatchStaff([accountant], tasks, { ...defaultStaffFilters, staffStatus: 'ready' }, '')).toEqual([]);
  expect(filterDispatchStaff([accountant], tasks, { ...defaultStaffFilters, staffStatus: 'busy' }, '')).toEqual([]);
  expect(filterDispatchStaff([accountant], tasks, defaultStaffFilters, '')).toEqual([]);
  const manager = { ...accountant, id: 'staff-9', roleCodes: [] };
  expect(filterDispatchStaff([manager, people[0]!], tasks, defaultStaffFilters, '')).toEqual([people[0]]);
  const both = { ...accountant, roleCodes: ['receptionist' as const, 'housekeeper' as const] };
  expect(dispatchStaffStatus(both, tasks)).toBe('busy');
});

it('combines accent-insensitive name and duty filters and resets to the complete roster', () => {
  expect(filterDispatchStaff(people, tasks, defaultStaffFilters, ' ANH DAO ').map((p) => p.id)).toEqual(['staff-6']);
  expect(
    filterDispatchStaff(people, tasks, { ...defaultStaffFilters, staffDuty: 'off-duty' }, '').map((p) => p.id),
  ).toEqual(['staff-5']);
  expect(filterDispatchStaff(people, tasks, defaultStaffFilters, '  ')).toEqual(people);
  expect(dispatchStaffStatus(people[5]!, tasks)).toBe('off-duty');
  expect(dispatchStaffStatus(people[5]!, undefined)).toBe('off-duty');
  expect(dispatchStaffStatus(people[0]!, undefined)).toBe('unknown');
});

it('includes supervisors for room inspection without treating other roles as available workers', () => {
  const manager = { id: 'manager', name: 'Quản lý', roleCodes: ['manager' as const], onDuty: true };
  expect(filterDispatchStaff([manager], [], defaultStaffFilters, '')).toEqual([manager]);
  expect(dispatchStaffStatus(manager, [])).toBe('ready');
  expect(dispatchStaffStatus(manager, undefined)).toBe('unknown');
  expect(dispatchStaffStatus({ ...manager, onDuty: false }, [])).toBe('off-duty');
});
