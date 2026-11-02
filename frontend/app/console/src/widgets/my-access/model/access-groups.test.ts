import { expect, it } from 'vitest';
import { accessGroups, GROUP_PREVIEW, previewOf } from './access-groups';

const source = (label: string) => label;

it('groups the caller grants by resource, keeping the order the server returned', () => {
  const groups = accessGroups(
    ['staff.account.update', 'booking.booking.read', 'staff.account.create', 'booking.booking.create'],
    source,
  );
  expect(groups.map((group) => group.title)).toEqual(['Nhân viên', 'Đặt phòng']);
  expect(groups[0]!.actions.map((action) => action.label)).toEqual(['Cập nhật', 'Tạo']);
  expect(groups[1]!.actions.map((action) => action.code)).toEqual(['booking.booking.read', 'booking.booking.create']);
});

it('counts a repeated code once and keeps an unknown resource visible under its code', () => {
  const groups = accessGroups(['booking.booking.read', 'booking.booking.read', 'mystery.thing.read'], source);
  expect(groups.map((group) => [group.title, group.actions.length])).toEqual([
    ['Đặt phòng', 1],
    ['mystery.thing', 1],
  ]);
  expect(accessGroups([], source)).toEqual([]);
});

it('translates the group and the action names into the active language', () => {
  const english: Record<string, string> = { 'Đặt phòng': 'Bookings', Xem: 'View' };
  const [group] = accessGroups(['booking.booking.read'], (label) => english[label] ?? label);
  expect([group!.title, group!.actions[0]!.label]).toEqual(['Bookings', 'View']);
});

it('folds a long group behind a count of what is hidden and shows all on request', () => {
  const codes = ['read', 'create', 'update', 'cancel', 'check_in', 'check_out', 'reverse_check_in'].map(
    (action) => `booking.booking.${action}`,
  );
  const [group] = accessGroups(codes, source);
  expect(previewOf(group!, false)).toMatchObject({ hidden: 7 - GROUP_PREVIEW, foldable: true });
  expect(previewOf(group!, false).shown).toHaveLength(GROUP_PREVIEW);
  expect(previewOf(group!, true)).toMatchObject({ hidden: 0, foldable: true });
  expect(previewOf(group!, true).shown).toHaveLength(7);
});

it('folds nothing in a group that fits the preview', () => {
  const [group] = accessGroups(['booking.booking.read', 'booking.booking.create'], source);
  expect(previewOf(group!, false)).toMatchObject({ hidden: 0, foldable: false });
});
