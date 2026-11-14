import type * as UiModule from '@di/ui';
import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const hooks = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial;
    return [
      hooks.values[index],
      (value: unknown) => {
        hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value;
      },
    ];
  },
}));
vi.mock('@di/ui', async (original) => ({
  ...(await original<typeof UiModule>()),
  Button: 'Button',
  Check: 'Check',
  SelectField: 'SelectField',
  Stack: 'Stack',
  Text: 'Text',
  XStack: 'XStack',
  useUiText: () => (key: string) => key,
}));
vi.mock('../../../shared/lib', () => ({
  markText: (key: string) => key,
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) =>
      key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
    message: (value: { key: string }) => value.key,
  }),
}));
import { GrantPermissionPicker } from './grant-permission-picker';
type Node = {
  type?: string;
  props?: { children?: unknown; accessibilityRole?: string; disabled?: boolean; onPress?: () => void };
};
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  const node = value as Node;
  return [node, ...nodes(node.props?.children)];
}
beforeEach(() => {
  hooks.values = [];
  hooks.index = 0;
});
it('adds only the selected action and keeps different rights separate', () => {
  const onChange = vi.fn();
  const render = () => {
    hooks.index = 0;
    return nodes(
      GrantPermissionPicker({
        options: [{ code: 'staff.account.read' }, { code: 'staff.account.update' }],
        selected: [],
        busy: false,
        onChange,
      }),
    );
  };
  const read = render().find((node) => node.props?.accessibilityRole === 'checkbox')!;
  read.props!.onPress!();
  const add = render().find((node) => node.props?.children === 'Thêm vào danh sách')!;
  expect(add.props!.disabled).toBe(false);
  add.props!.onPress!();
  expect(onChange).toHaveBeenCalledWith(['staff.account.read']);
});
it('does not offer already-selected or unavailable permissions', () => {
  const tree = nodes(
    GrantPermissionPicker({
      options: [{ code: 'staff.account.read' }],
      selected: ['staff.account.read'],
      busy: false,
      onChange: vi.fn(),
    }),
  );
  expect(tree.filter((node) => node.type === 'SelectField')).toHaveLength(0);
  expect(tree.filter((node) => node.props?.accessibilityRole === 'checkbox')).toHaveLength(0);
});
it('keeps add enabled with nothing checked and adds nothing', () => {
  const onChange = vi.fn();
  hooks.index = 0;
  const add = nodes(
    GrantPermissionPicker({ options: [{ code: 'staff.account.read' }], selected: [], busy: false, onChange }),
  ).find((node) => node.props?.children === 'Thêm vào danh sách')!;
  expect(add.props!.disabled).toBe(false);
  add.props!.onPress!();
  expect(onChange).not.toHaveBeenCalled();
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
