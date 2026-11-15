import type * as ReactModule from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const hooks = vi.hoisted(() => ({ values: [] as unknown[], index: 0, cleanup: undefined as (() => void) | undefined }));
const query = vi.hoisted(() => ({
  items: [] as Array<{ id: string; name: string; email: string; active: boolean }>,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [
      hooks.values[index],
      (value: unknown) => {
        hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.values)) hooks.values[index] = { current: initial };
    return hooks.values[index];
  },
  useEffect: (effect: () => () => void) => {
    if (!hooks.cleanup) hooks.cleanup = effect();
  },
}));
vi.mock('../../../widgets/mobile-header', () => ({ useMobileHeaderRefresh: vi.fn() }));
vi.mock('react-native', () => ({
  ScrollView: 'ScrollView',
  AccessibilityInfo: {
    isReduceMotionEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  },
}));
vi.mock('@di/ui/pager.native', () => ({ Pagination: 'Pagination' }));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'Button',
      'Check',
      'OnboardingAnchor',
      'ControlDensityProvider',
      'SearchFilterBar',
      'InteractionRow',
      'Card',
      'ChevronDown',
      'ChevronRight',
      'LoadFailedState',
      'Input',
      'Plus',
      'RefreshCw',
      'Search',
      'LoadingSkeleton',
      'MobileSubHeader',
      'Spinner',
      'Stack',
      'StatusPill',
      'SvgAsset',
      'Text',
      'ToastNotice',
      'UserRound',
      'XStack',
    ].map((name) => [name, name]),
  ),
  useApplicationColor: (key: string) => key,
}));
vi.mock('../../../widgets/mobile-empty-card', () => ({ MobileEmptyCard: 'MobileEmptyCard' }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: { items: query.items, hasNext: true },
    isPending: false,
    isError: false,
    isFetching: false,
  }),
}));
vi.mock('../../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  markText: (key: string) => key,
  mobileListCardFrame: { borderRadius: 16 },
  useMobileIconFrame: () => ({ darkFrame: {} }),
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) =>
      key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
    errorText: () => 'error',
  }),
}));
vi.mock('@repo/entities/staff', () => ({ staffListQueryOptions: vi.fn() }));
import { staffListQueryOptions } from '@repo/entities/staff';
import type { CreateStaffDependencies } from '@repo/features/create-staff';
import { StaffPage } from './staff-page';
type Node = {
  type?: string;
  props?: {
    children?: unknown;
    onChangeText?: (text: string) => void;
    onSubmitEditing?: () => void;
    onPress?: () => void;
    onChange?: (text: string) => void;
    onSubmit?: () => void;
    onFilter?: () => void;
    accessibilityLabel?: string;
    page?: number;
    onPage?: (page: number) => void;
    borderRadius?: number;
    width?: number;
    height?: number;
    tone?: string;
    size?: number;
    zIndex?: number;
    backgroundColor?: string;
  };
};
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  const node = value as Node;
  const children =
    typeof node.type === 'function' ? (node.type as (props: unknown) => unknown)(node.props) : node.props?.children;
  return [node, ...nodes(children)];
}
const dependencies = { client: {}, sessionScope: 'session', accommodationId: 'hotel' } as CreateStaffDependencies;
function render() {
  hooks.index = 0;
  return nodes(StaffPage({ dependencies, onOpen: vi.fn() }));
}
function input(text: string) {
  render().find((node) => node.type === 'SearchFilterBar')!.props!.onChange!(text);
}
function press(label: string) {
  const tree = render();
  if (label === 'Trang tiếp theo') {
    const pager = tree.find((node) => node.type === 'Pagination')!.props!;
    pager.onPage!(pager.page! + 1);
    return;
  }
  if (label === 'Tìm') {
    tree.find((node) => node.type === 'SearchFilterBar')!.props!.onSubmit!();
    return;
  }
  const textOf = (value: unknown): string => {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(textOf).join('');
    return value && typeof value === 'object' ? textOf((value as Node).props?.children) : '';
  };
  tree.find((node) => node.props?.onPress && textOf(node.props.children) === label)!.props!.onPress!();
}
function openFilters() {
  render().find((node) => node.props?.accessibilityLabel === 'Chọn trường tìm kiếm')!.props!.onPress!();
}
function filter() {
  render();
  return vi.mocked(staffListQueryOptions).mock.calls.at(-1)![3];
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  hooks.values = [];
  hooks.index = 0;
  hooks.cleanup = undefined;
  query.items = [];
});
afterEach(() => {
  hooks.cleanup?.();
  vi.useRealTimers();
});
it('waits 300 ms after the latest keystroke and resets pagination when applying search', () => {
  press('Trang tiếp theo');
  input('A');
  vi.advanceTimersByTime(200);
  input(' An ');
  vi.advanceTimersByTime(299);
  expect(filter()).toMatchObject({ page: 1, name: undefined });
  vi.advanceTimersByTime(1);
  expect(filter()).toMatchObject({ page: 0, name: 'An' });
});
it.each(['', '   '])('clears immediately for %j, retaining status and cancelling pending search', (value) => {
  openFilters();
  press('Tạm ngưng');
  input('An');
  vi.advanceTimersByTime(300);
  press('Trang tiếp theo');
  input('Anh');
  input(value);
  expect(filter()).toMatchObject({ page: 0, name: undefined, active: false });
  vi.advanceTimersByTime(300);
  expect(filter()).toMatchObject({ name: undefined });
});
it('changing search field cancels the old search and searches email independently', () => {
  openFilters();
  input('An');
  press('Email');
  vi.advanceTimersByTime(300);
  expect(filter()).toMatchObject({ page: 0, email: undefined });
  expect(filter()).not.toHaveProperty('name');
  input('an@example.test');
  vi.advanceTimersByTime(300);
  expect(filter()).toMatchObject({ email: 'an@example.test' });
});
it('manual submit applies immediately and cancels pending debounce', () => {
  input('An');
  press('Tìm');
  expect(filter()).toMatchObject({ name: 'An' });
  press('Trang tiếp theo');
  vi.advanceTimersByTime(300);
  expect(filter()).toMatchObject({ page: 1 });
});
it('unmount cancels pending debounce', () => {
  input('An');
  hooks.cleanup!();
  expect(vi.getTimerCount()).toBe(0);
});
it('uses the merged develop card pattern for staff rows', () => {
  query.items = [{ id: 'staff-1', name: 'Nguyễn An', email: 'an@example.test', active: true }];

  const tree = render();

  expect(tree.find((node) => node.type === 'Card')?.props?.borderRadius).toBe(16);
  expect(tree.find((node) => node.type === 'StatusPill')?.props?.tone).toBe('success');
  expect(tree.find((node) => node.type === 'ChevronRight')?.props?.size).toBe(18);
  expect(tree.find((node) => node.props?.width === 44 && node.props?.height === 44)).toBeDefined();
});
it('uses the shared mobile empty card when no staff match', () => {
  expect(render().some((node) => node.type === 'MobileEmptyCard')).toBe(true);
});
it('renders the staff header and filters directly from its status tabs', () => {
  const tree = render();
  const header = tree.find((node) => node.type === 'MobileSubHeader');
  expect(header).toBeDefined();
  expect(header?.props).toMatchObject({
    titleFontWeight: 'bold',
    titleFontSize: 20,
    titleLineHeight: 26,
  });
  expect(tree.some((node) => node.type === 'Stack' && node.props?.backgroundColor === '$surfaceWhiteThemed')).toBe(
    true,
  );
  expect(tree.some((node) => node.type === 'ChevronDown')).toBe(true);

  press('Hoạt động');

  expect(filter()).toMatchObject({ page: 0, active: true });
});
it('raises the search field dropdown above the status tabs while it is open', () => {
  openFilters();

  expect(render().some((node) => node.props?.zIndex === 30)).toBe(true);
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
