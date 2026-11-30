import { expect, it, vi } from 'vitest';

vi.mock('@di/ui', () =>
  Object.fromEntries(['CompactChatAvatar', 'Text', 'XStack', 'YStack'].map((name) => [name, name])),
);
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string) => key,
  translateMessage: (message: { key: string }) => message.key,
}));
import { StayOccupants, type StayOccupant } from './stay-occupants';

const occupants: StayOccupant[] = [
  { id: 'primary', fullName: 'Nguyễn Minh Anh', erased: false, isPrimary: true, ageGroup: 'ADULT' },
  { id: 'companion', fullName: 'Trần Lan', erased: false, isPrimary: false, ageGroup: 'ADULT' },
  { id: 'child', fullName: 'Nguyễn An', erased: false, isPrimary: false, ageGroup: 'CHILD' },
];
type Node = { props: { children?: unknown; [key: string]: unknown } };
function nodes(value: unknown): Node[] {
  return Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
}
it('shows the admitted companions and child as well as the representative', () => {
  const output = JSON.stringify(StayOccupants({ occupants, canReadNames: true }));
  for (const person of occupants) expect(output).toContain(person.fullName);
  const all = nodes(StayOccupants({ occupants, canReadNames: true }));
  expect(all.filter((node) => node.props.children === 'Đại diện')).toHaveLength(1);
  expect(all.filter((node) => node.props.children === 'Trẻ em')).toHaveLength(1);
});
it('does not reveal cached names in text or avatar props after identity permission is removed', () => {
  const output = JSON.stringify(StayOccupants({ occupants, canReadNames: false }));
  for (const person of occupants) expect(output).not.toContain(person.fullName);
  expect(
    nodes(StayOccupants({ occupants, canReadNames: false })).filter((node) => node.props.name === 'Khách lưu trú'),
  ).toHaveLength(3);
});
it('does not fabricate a guest when the stay contains no occupants', () => {
  expect(nodes(StayOccupants({ occupants: [], canReadNames: true }))).toHaveLength(1);
});
it('says a deleted person is erased whoever looks, and a hidden name only for a viewer without permission', () => {
  const erased: StayOccupant = { id: 'gone', fullName: null, erased: true, isPrimary: false, ageGroup: 'ADULT' };
  const names = (value: StayOccupant[], canReadNames: boolean) =>
    nodes(StayOccupants({ occupants: value, canReadNames }))
      .map((node) => node.props.name)
      .filter(Boolean);
  expect(names([erased], true)).toEqual(['Đã xóa']);
  expect(names([erased], false)).toEqual(['Đã xóa']);
  expect(names([occupants[1]!], false)).toEqual(['Khách lưu trú']);
});
