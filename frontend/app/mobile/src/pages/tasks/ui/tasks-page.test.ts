import type * as ReactModule from 'react';
import type * as TaskModule from '@repo/entities/task';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const feed = vi.hoisted(() => ({
  tasks: [] as Array<{ id: string; status: string; ownerStaffId: string | null; updatedAt: string }>,
  loaded: true,
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useDeferredValue: (value: unknown) => value,
  useMemo: (factory: () => unknown) => factory(),
  useCallback: (fn: unknown) => fn,
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: feed.loaded ? feed.tasks : undefined,
    isSuccess: feed.loaded,
    isPending: !feed.loaded,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useInfiniteQuery: () => ({ data: undefined, isPending: false, isError: false, hasNextPage: false }),
  useQueries: () => [],
  useMutation: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'OnboardingAnchor',
      'ToastNotice',
      'Button',
      'DatePicker',
      'EmptyState',
      'History',
      'SearchFilterBar',
      'InteractionRow',
      'LoadFailedState',
      'LoadingSkeleton',
      'Stack',
      'Text',
      'XStack',
      'Tabs',
      'Check',
      'CheckCircle',
      'Clock',
      'Inbox',
      'ListChecks',
      'MobileSubHeader',
      'RefreshCw',
    ].map((name) => [name, name]),
  ),
}));
vi.mock('@di/ui/list-layout.native', () => ({ ListLayout: 'ListLayout' }));
vi.mock('../../../widgets/mobile-list-tabs', () => ({ MobileListTabs: 'MobileListTabs' }));
vi.mock('@di/ui/pager.native', () => ({
  Pagination: 'Pagination',
  usePagination: () => ({ page: 0, size: 20, total: 0, rows: [], setPage: vi.fn() }),
}));
vi.mock('../../../shared/ui', () => ({ MobileDialog: 'ContentDialog' }));
vi.mock('@repo/entities/property', () => ({
  floorFeedQueryOptions: () => ({}),
  roomQueryOptions: () => ({}),
}));
vi.mock('@repo/entities/task', async (importOriginal) => ({
  ...(await importOriginal<typeof TaskModule>()),
  taskCollectionQueryOptions: () => ({}),
}));
vi.mock('@repo/features/claim-task', () => ({ claimTaskMutationOptions: () => ({}) }));
vi.mock('../../../widgets/task-card', () => ({ TaskCard: 'TaskCard' }));
vi.mock('../../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  markText: vi.fn(),
  useMobileText: () => ({
    t: (key: string, ...args: unknown[]) =>
      args.reduce<string>((text, arg, i) => text.replace(`{${i}}`, String(arg)), key),
    errorText: String,
    dateLocale: 'vi-VN',
    hotelDay: (value: number | string) => new Date(value).toISOString().slice(0, 10),
  }),
}));
import { TasksPage } from './tasks-page';

type Node = { type: unknown; props: Record<string, unknown> };
function find(node: unknown, type: unknown): Node | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, type)).find(Boolean);
  if (typeof node !== 'object' || node === null) return undefined;
  const element = node as Node;
  return element.type === type ? element : (find(element.props?.children, type) ?? find(element.props?.toolbar, type));
}
type Item = { value: string; label: string; short: string; count?: number; icon?: Node };
const today = new Date().toISOString();
const render = (props: Record<string, unknown> = {}) =>
  find(
    TasksPage({
      dependencies: { client: {}, queryClient: {}, sessionScope: 's', accommodationId: 'h' },
      staffId: 'me',
      canReadRooms: false,
      canReadFloors: false,
      canClaim: (task: { id: string }) => task.id.startsWith('open'),
      onOpen: vi.fn(),
      ...props,
    } as unknown as Parameters<typeof TasksPage>[0]),
    'MobileListTabs',
  );
const items = (props?: Record<string, unknown>) => render(props)?.props.items as Item[];

beforeEach(() => {
  feed.loaded = true;
  feed.tasks = [
    { id: 'open-1', status: 'pending', ownerStaffId: null, updatedAt: today },
    { id: 'open-2', status: 'pending', ownerStaffId: null, updatedAt: today },
    { id: 'mine-1', status: 'claimed', ownerStaffId: 'me', updatedAt: today },
    { id: 'done-1', status: 'completed', ownerStaffId: 'me', updatedAt: today },
    { id: 'done-2', status: 'completed', ownerStaffId: 'me', updatedAt: today },
    { id: 'done-3', status: 'completed', ownerStaffId: 'someone', updatedAt: today },
  ];
});

describe('the task tabs on a narrow screen', () => {
  it('lists waiting, active and completed with names and counts, without icons', () => {
    expect(items().map(({ value, short, count, icon }) => ({ value, short, count, icon }))).toEqual([
      { value: 'waiting', short: 'Chờ nhận', count: 2, icon: undefined },
      { value: 'active', short: 'Đang xử lý', count: 1, icon: undefined },
      { value: 'completed', short: 'Hoàn thành', count: 2, icon: undefined },
    ]);
  });

  it('keeps the full name with its count as the accessible label of every tab', () => {
    expect(items().map((item) => item.label)).toEqual(['Chờ nhận (2)', 'Đang xử lý (1)', 'Đã hoàn thành (2)']);
  });

  it('shows no count before the tasks are known, only the name', () => {
    feed.loaded = false;
    expect(items().map(({ label, short, count }) => ({ label, short, count }))).toEqual([
      { label: 'Chờ nhận', short: 'Chờ nhận', count: undefined },
      { label: 'Đang xử lý', short: 'Đang xử lý', count: undefined },
      { label: 'Đã hoàn thành', short: 'Hoàn thành', count: undefined },
    ]);
  });

  it('has no tabs in the history view', () => {
    expect(render({ history: true })).toBeUndefined();
  });
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
