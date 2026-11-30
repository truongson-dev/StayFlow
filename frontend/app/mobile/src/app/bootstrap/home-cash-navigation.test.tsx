import type * as ReactModule from 'react';
import { expect, it, vi } from 'vitest';
import type { Screen } from './workspace-screen';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useMemo: (calculate: () => unknown) => calculate(),
}));
vi.mock('@tanstack/react-query', () => ({
  // Cached figures remain present even for disabled reads, so the page must still enforce its grants.
  useQuery: ({ kind }: { kind: string }) => ({
    isPending: false,
    isError: false,
    data:
      kind === 'cash'
        ? { businessDate: '2026-10-31', summary: { totalIn: 100, totalOut: 0, net: 100, byGroup: [] } }
        : [],
  }),
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(
    [
      'OnboardingAnchor',
      'ToastNotice',
      'SearchFilterBar',
      'InteractionRow',
      'LoadFailedState',
      'LoadingSkeleton',
      'Stack',
      'StatusPill',
      'LogIn',
      'LogOut',
      'EmptyState',
      'Text',
      'XStack',
    ].map((name) => [name, name]),
  ),
  useCalendarFormat: () => ({ short: (day: string) => day }),
  designTokens: { space: { lg: 16 } },
}));
vi.mock('@di/ui/list-layout.native', () => ({ ListLayout: 'ListLayout' }));
vi.mock('@di/ui/pager.native', () => ({ Pagination: 'Pagination', usePagination: () => ({ rows: [] }) }));
vi.mock('@di/ui/option-dialog.native', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@repo/entities/cash-book', () => ({ currentCashSummaryQueryOptions: () => ({ kind: 'cash' }) }));
vi.mock('@repo/entities/debt', () => ({
  debtCollectionQueryOptions: () => ({ kind: 'debts' }),
  isDebtOpen: () => false,
  isDebtOverdue: () => false,
}));
vi.mock('../../pages/home', () => ({ HomePage: 'HomePage' }));
vi.mock('../../pages/inventory', () => ({ InventoryPage: 'InventoryPage' }));
vi.mock('../../pages/notifications', () => ({ NotificationsPage: 'NotificationsPage' }));
vi.mock('../../pages/work-shift', () => ({ EndShiftPage: 'EndShiftPage' }));
vi.mock('../../widgets/work-shift', () => ({ WorkShiftPanel: 'WorkShiftPanel' }));
vi.mock('../../widgets/mobile-list-tabs', () => ({ MobileListTabs: 'MobileListTabs' }));
vi.mock('../../widgets/home-back-office', () => ({
  BackOfficeMetricCard: 'BackOfficeMetricCard',
  DailyCashSummaryCard: 'DailyCashSummaryCard',
}));
vi.mock('../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  markText: (key: string) => key,
  formatMobileMoney: (amount: number) => String(amount),
  useMobileText: () => ({ t: (key: string) => key, dateLocale: 'vi-VN', errorText: String }),
}));

import { CashSummaryPage } from '../../pages/cash-summary';
import { HomeScreens } from './home-screens';

type Node = { type: unknown; props: Record<string, unknown> };
function find(value: unknown, type: unknown, matches?: (node: Node) => boolean): Node | undefined {
  if (Array.isArray(value)) return value.map((child) => find(child, type, matches)).find(Boolean);
  if (!value || typeof value !== 'object' || !('props' in value)) return undefined;
  const node = value as Node;
  return node.type === type && (!matches || matches(node))
    ? node
    : (find(node.props.children, type, matches) ?? find(node.props.toolbar, type, matches));
}

function homeScreen(screen: Screen, open = vi.fn()) {
  return HomeScreens({
    screen,
    open,
    identity: { type: 'STAFF', id: 'receptionist', roleCodes: ['receptionist'] },
    rights: { canReadCash: true, canReadDebts: true },
    runtime: { getSessionScope: () => 'session', sessionStore: { now: () => 0 } },
    dependencies: {},
    duty: { shift: null, getRemainingMs: () => 0 },
    today: '2026-11-11',
  } as unknown as Parameters<typeof HomeScreens>[0]);
}

function expectPane(tree: unknown, expected: 'cash' | 'debts' | undefined) {
  expect(Boolean(find(tree, 'DailyCashSummaryCard'))).toBe(expected === 'cash');
  expect(Boolean(find(tree, 'BackOfficeMetricCard'))).toBe(expected === 'debts');
}

it.each(['cash', 'debts'] as const)('opens the %s tab from Home and displays that pane on arrival', (tab) => {
  const open = vi.fn();
  const home = find(homeScreen({ name: 'home' }, open), 'HomePage')!;
  const actions = home.props.cashSummary as { onOpen: () => void; onOpenDebts: () => void };
  (tab === 'cash' ? actions.onOpen : actions.onOpenDebts)();
  expect(open).toHaveBeenCalledExactlyOnceWith({ name: 'cash-summary', tab });
  const destination = find(homeScreen(open.mock.calls[0]![0] as Screen), CashSummaryPage)!;
  const page = CashSummaryPage(destination.props as Parameters<typeof CashSummaryPage>[0]);
  expect(find(page, 'MobileListTabs')?.props.value).toBe(tab);
  expectPane(page, tab);
});

it('opens notifications from the Home header for compact staff navigation', () => {
  const open = vi.fn();
  const home = find(
    HomeScreens({
      screen: { name: 'home' },
      open,
      identity: { type: 'STAFF', id: 'storekeeper', roleCodes: ['storekeeper'] },
      rights: { canReadCash: false, canReadDebts: false, compactStaffNavigation: true },
      recipientId: 'storekeeper',
      unreadCount: 4,
      runtime: { getSessionScope: () => 'session', sessionStore: { now: () => 0 } },
      dependencies: {},
      duty: { shift: null, getRemainingMs: () => 0 },
      today: '2026-11-11',
    } as unknown as Parameters<typeof HomeScreens>[0]),
    'HomePage',
  )!;

  expect(home.props.compactStaffNavigation).toBe(true);
  expect(home.props.unreadCount).toBe(4);
  (home.props.onNotifications as () => void)();
  expect(open).toHaveBeenCalledExactlyOnceWith({ name: 'notifications' });
});

it.each([
  { initialTab: undefined, canReadCash: true, canReadDebts: true, expected: 'cash' },
  { initialTab: 'debts', canReadCash: true, canReadDebts: false, expected: 'cash' },
  { initialTab: 'cash', canReadCash: false, canReadDebts: true, expected: 'debts' },
  { initialTab: 'debts', canReadCash: false, canReadDebts: false, expected: undefined },
] as const)('respects access and legacy entry: %j', ({ initialTab, canReadCash, canReadDebts, expected }) => {
  const page = CashSummaryPage({
    dependencies: {} as Parameters<typeof CashSummaryPage>[0]['dependencies'],
    today: '2026-11-11',
    initialTab,
    canReadCash,
    canReadDebts,
  });
  expectPane(page, expected);
});

vi.mock('../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
