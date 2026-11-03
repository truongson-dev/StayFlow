import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Briefcase',
      'Building2',
      'Button',
      'ChoiceTile',
      'ChoiceTileGroup',
      'IdCard',
      'ShieldCheck',
      'Text',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
    message: (value: { key: string }) => value.key,
  }),
}));
import type { ConsoleRole } from '@repo/features/sign-in';
import { firstRoleTileId, RolePickerDialog } from './role-picker-dialog';

type Node = { type: unknown; props: Record<string, unknown> };
/** Every element of the dialog, including the ones passed as props such as the footer. */
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...Object.values(node.props).flatMap(nodes)];
}
const words = (value: unknown): string =>
  Array.isArray(value)
    ? value.map(words).join('')
    : typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'props' in value
        ? words((value as Node).props.children)
        : '';

const owner: ConsoleRole = {
  type: 'OWNER',
  hotelName: 'Lampham Luxury hotel',
  otherHotelCount: 1,
  agencyName: null,
  staffRoleCodes: [],
};
const agency: ConsoleRole = {
  type: 'AGENCY',
  hotelName: null,
  otherHotelCount: 0,
  agencyName: 'DiiD Partners',
  staffRoleCodes: [],
};
const staff: ConsoleRole = {
  type: 'STAFF',
  hotelName: 'Sông Hàn Riverside',
  otherHotelCount: 0,
  agencyName: null,
  staffRoleCodes: ['manager'],
};
beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());

const handlers = () => ({ onChoose: vi.fn(), onClose: vi.fn(), onOtherEmail: vi.fn() });
const dialog = (roles: ConsoleRole[], busy = false, on = handlers()) => nodes(RolePickerDialog({ roles, busy, ...on }));
const tiles = (roles: ConsoleRole[], busy = false) => dialog(roles, busy).filter((node) => node.type === 'ChoiceTile');

it('shows one tile per role, in the order given, each with what the role enters', () => {
  expect(tiles([owner, agency, staff]).map((tile) => [tile.props.title, tile.props.description])).toEqual([
    ['Chủ khách sạn', 'Lampham Luxury hotel · và 1 khách sạn khác'],
    ['Đại lý', 'DiiD Partners'],
    ['Nhân viên', 'Quản lý · Sông Hàn Riverside'],
  ]);
});

it('names the hotel alone when the owner has one, and shows only what exists', () => {
  expect(
    tiles([
      { ...owner, otherHotelCount: 0 },
      { ...owner, type: 'AGENCY', hotelName: null, otherHotelCount: 0 },
    ]).map((tile) => tile.props.description),
  ).toEqual(['Lampham Luxury hotel', undefined]);
});

it('joins several staff roles and shows a code outside the catalog as it has it', () => {
  const [tile] = tiles([{ ...staff, staffRoleCodes: ['receptionist', 'custom-role'] }]);
  expect(tile!.props.description).toBe('Lễ tân, custom-role · Sông Hàn Riverside');
});

it('opens with focus on the first tile, whose id the tiles carry in order', () => {
  const found = dialog([owner, staff]);
  expect(found.find((node) => node.type === 'ContentDialog')!.props.initialFocusId).toBe(firstRoleTileId);
  expect(tiles([owner, staff]).map((tile) => tile.props.id)).toEqual([firstRoleTileId, 'console-role-1']);
});

it('sends the code to the role that was pressed, and to no other', () => {
  const on = handlers();
  const found = dialog([owner, agency, staff], false, on).filter((node) => node.type === 'ChoiceTile');
  (found[1]!.props.onPress as () => void)();
  expect(on.onChoose.mock.calls).toEqual([['AGENCY']]);
});

it('says the code goes to the email, and lets the person leave for another email or close', () => {
  const on = handlers();
  const found = dialog([owner, staff], false, on);
  expect(found.map((node) => words(node)).join(' ')).toContain('Mã OTP sẽ gửi tới email sau khi chọn.');
  const other = found.find((node) => node.type === 'Button' && words(node).includes('Dùng email khác'))!;
  expect(other.props.type).toBe('button');
  (other.props.onPress as () => void)();
  (found.find((node) => node.type === 'ContentDialog')!.props.onClose as () => void)();
  expect([on.onOtherEmail.mock.calls.length, on.onClose.mock.calls.length]).toEqual([1, 1]);
});

it('holds every control while a code is being sent', () => {
  const found = dialog([owner, staff], true);
  expect(tiles([owner, staff], true).map((tile) => tile.props.disabled)).toEqual([true, true]);
  expect(found.find((node) => node.type === 'ContentDialog')!.props.closeDisabled).toBe(true);
  expect(found.find((node) => node.type === 'Button')!.props.disabled).toBe(true);
});
