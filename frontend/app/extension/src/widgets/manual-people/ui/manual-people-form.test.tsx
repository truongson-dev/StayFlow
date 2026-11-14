import { expect, it, vi } from 'vitest';
import { emptyPerson, type ManualEntry } from '@repo/features/check-in-stay';

vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Button', 'DateField', 'Field', 'Input', 'Plus', 'SelectField', 'Text', 'Trash2', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string, ...args: unknown[]) =>
    args.reduce<string>((text, arg, i) => text.replace(`{${i}}`, `${arg}`), key),
  useUiLanguage: () => undefined,
  getUiDateLocale: () => 'vi',
}));
import { ManualPeopleForm } from './manual-people-form';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  const rendered =
    typeof node.type === 'function' ? (node.type as (props: Node['props']) => unknown)(node.props) : null;
  return [node, ...nodes(rendered ?? node.props.children)];
}
const entry = (key: string, person = emptyPerson()): ManualEntry => ({ key, person });
const render = (entries: ManualEntry[], overrides: Partial<Parameters<typeof ManualPeopleForm>[0]> = {}) =>
  nodes(
    ManualPeopleForm({
      entries,
      today: '2026-10-29',
      disabled: false,
      canAdd: true,
      canRemove: false,
      onChange: vi.fn(),
      onAdd: vi.fn(),
      onRemove: vi.fn(),
      ...overrides,
    }),
  );
const fields = (found: Node[]) =>
  found
    .filter((node) => node.type === 'Field' || node.type === 'DateField')
    .map((node) => [node.props.label, node.props.required === true, node.props.name]);

it('asks the same fields in the same order as the Console, each keyed by its guest', () => {
  expect(fields(render([entry('a')]))).toEqual([
    ['Họ và tên', true, 'a.fullName'],
    ['Ngày sinh', true, 'a.dateOfBirth'],
    ['Giới tính', true, 'a.gender'],
    ['Quốc tịch', true, 'a.nationality'],
    ['Loại giấy tờ', false, 'a.documentType'],
    ['Số giấy tờ', true, 'a.documentNumber'],
    ['Địa chỉ', true, 'a.address'],
    ['Số điện thoại', false, 'a.phone'],
    ['Lý do lưu trú', true, 'a.stayPurpose'],
  ]);
});

it('asks no document of a child under the document age, and the purpose detail only for another reason', () => {
  const child = { ...emptyPerson(), dateOfBirth: '2020-01-01' };
  expect(fields(render([entry('a', child)])).find(([label]) => label === 'Số giấy tờ')?.[1]).toBe(false);
  expect(fields(render([entry('a')])).map(([label]) => label)).not.toContain('Lý do lưu trú chi tiết');
  const other = { ...emptyPerson(), stayPurpose: 'other' as const };
  expect(fields(render([entry('a', other)])).map(([label]) => label)).toContain('Lý do lưu trú chi tiết');
});

it('names the first guest the representative', () => {
  const groups = render([entry('a'), entry('b')], { canRemove: true })
    .filter((node) => node.props.role === 'group')
    .map((node) => node.props['aria-label']);
  expect(groups).toEqual(['Khách 1 · Người đại diện', 'Khách 2']);
});

it('lets any guest be removed while there is more than one, the representative included, and never the only one', () => {
  const removals = (canRemove: boolean) =>
    render([entry('a'), entry('b')], { canRemove })
      .filter((node) => node.type === 'Button' && node.props.iconOnly)
      .map((node) => node.props['aria-label']);
  expect(removals(true)).toEqual(['Xóa khách 1', 'Xóa khách 2']);
  expect(removals(false)).toEqual([]);
});

it('removes the guest whose card was pressed', () => {
  const onRemove = vi.fn();
  const found = render([entry('a'), entry('b')], { canRemove: true, onRemove });
  const removeFirst = found.find((node) => node.props['aria-label'] === 'Xóa khách 1')!;
  (removeFirst.props.onPress as () => void)();
  expect(onRemove).toHaveBeenCalledWith('a');
});

it('stops offering another guest at the room limit', () => {
  const buttons = (canAdd: boolean) => render([entry('a')], { canAdd }).filter((node) => node.type === 'Button');
  expect(buttons(true)).toHaveLength(1);
  expect(buttons(false)).toHaveLength(0);
});
