import { expect, it } from 'vitest';
import type { Staff } from '@repo/entities/staff';
import { directoryOf } from './directory';

const owner = { name: 'Lâm phạm', email: 'owner@example.com', phone: null, active: true };
const staff = (id: string, name: string, active = true): Staff => ({
  id,
  accommodationId: 'hotel',
  email: `${id}@example.com`,
  name,
  phone: id === 'a' ? '0901234567' : null,
  active,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
});
const team = [staff('a', 'An Nguyễn'), staff('b', 'Bình Trần', false)];

it('pins the Owner first and counts them as an active member', () => {
  const directory = directoryOf(owner, true, team, '');
  expect(directory.rows.map((row) => (row.kind === 'owner' ? 'owner' : row.staff.id))).toEqual(['owner', 'a', 'b']);
  expect(directory.total).toBe(3);
  expect(directory.active).toBe(2);
});

it('lists a hotel without Staff as just its Owner', () => {
  const directory = directoryOf(owner, false, [], '');
  expect(directory.rows).toEqual([{ kind: 'owner', owner, viewerIsOwner: false }]);
  expect([directory.total, directory.active]).toEqual([1, 1]);
});

it('keeps the viewer flag on the Owner row so only the Owner sees "Bạn"', () => {
  expect(directoryOf(owner, true, [], '').rows[0]).toMatchObject({ viewerIsOwner: true });
  expect(directoryOf(owner, false, [], '').rows[0]).toMatchObject({ viewerIsOwner: false });
});

it('matches the Owner by name or email like any Staff and keeps the totals of the whole hotel', () => {
  const byName = directoryOf(owner, true, team, 'lâm');
  expect(byName.rows.map((row) => row.kind)).toEqual(['owner']);
  expect(byName.total).toBe(3);
  expect(directoryOf(owner, true, team, 'owner@').rows).toHaveLength(1);
  expect(directoryOf(owner, true, team, '0901').rows.map((row) => row.kind)).toEqual(['staff']);
  expect(directoryOf(owner, true, team, 'không có ai').rows).toEqual([]);
});

it('keeps an inactive Owner pinned and excludes them from the active count even under a filter', () => {
  const inactive = { ...owner, active: false };
  const directory = directoryOf(inactive, false, team, '');
  expect(directory.rows[0]).toMatchObject({ kind: 'owner', owner: { active: false } });
  expect([directory.total, directory.active]).toEqual([3, 1]);
  expect(directoryOf(inactive, false, team, 'owner@').active).toBe(1);
  expect(directoryOf(inactive, false, [], '').active).toBe(0);
});
