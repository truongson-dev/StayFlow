import { expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ kind }: { kind: string }) => ({
    isPending: false,
    isError: false,
    data:
      kind === 'cash'
        ? {
            businessDate: '2026-09-25',
            summary: { totalIn: 987654321, totalOut: 123, net: 987654198, byGroup: [], byMethod: [] },
          }
        : kind === 'items'
          ? []
          : { items: [{ kind: 'AR', totalRemaining: 3333 }] },
  }),
}));
vi.mock('@repo/entities/cash-book', () => ({ currentCashSummaryQueryOptions: () => ({ kind: 'cash' }) }));
vi.mock('@repo/entities/debt', () => ({ debtSummaryQueryOptions: () => ({ kind: 'debts' }) }));
vi.mock('@repo/entities/inventory', () => ({ catalogItemCollectionQueryOptions: () => ({ kind: 'items' }) }));
vi.mock('@repo/shared/lib', () => ({
  formatMoney: (value: number) => String(value),
  formatBusinessDate: (value: string) => value,
}));
vi.mock('@di/ui', () => ({
  ToastNotice: 'ToastNotice',
  Button: 'Button',
  LoadFailedState: 'LoadFailedState',
  LoadingSkeleton: 'LoadingSkeleton',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Calendar: 'Calendar',
  Card: 'Card',
  ChevronRight: 'ChevronRight',
  ContentActionCard: 'ContentActionCard',
  Clipboard: 'Clipboard',
  LogIn: 'LogIn',
  LogOut: 'LogOut',
  MobileDashboardMetricCard: ({ value, label }: { value: string; label: string }) => `${label} ${value}`,
  Stack: 'Stack',
  Text: 'Text',
  XStack: 'XStack',
  Wallet: 'Wallet',
  Package: 'Package',
}));
vi.mock('../../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  mobileDarkCardFrame: {},
  useMobileIconFrame: () => ({ color: 'currentColor', darkFrame: {} }),
  markText: (key: string) => key,
  formatMobileSummaryMoney: (value: number) => String(value),
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) => key.replace('{0}', String(values[0])),
    dateLocale: 'vi-VN',
  }),
}));
import { HomeManagementSummary } from './home-back-office';
import { DailyCashSummaryCard } from './daily-cash-summary-card';
import { BackOfficeMetricCard } from './back-office-metric-card';

function text(value: unknown, separator = ' '): string {
  if (Array.isArray(value)) return value.map((child) => text(child, separator)).join(separator);
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (!value || typeof value !== 'object' || !('props' in value)) return '';
  const node = value as { type: unknown; props: { children?: unknown } };
  return typeof node.type === 'function'
    ? text(node.type(node.props), separator)
    : text(node.props.children, separator);
}
const render = (canReadCash: boolean, canReadDebts: boolean) =>
  text(
    HomeManagementSummary({
      dependencies: {} as Parameters<typeof HomeManagementSummary>[0]['dependencies'],
      owner: false,
      cashSummary: { canReadCash, canReadDebts, onOpen: () => {}, onOpenDebts: () => {} },
      showPayables: true,
    }),
  ).replace(/\s+/g, ' ');

it('uses the accounting date returned by Finance and keeps the cash card hidden without cash permission', () => {
  const content = render(true, false);
  expect(content).toContain('Ngày kế toán: 2026-09-25');
  expect(content).toContain('987654321');
  expect(content).not.toContain('Thực thu:');
  expect(render(false, true)).not.toContain('987654321');
});

it('hides cached cash or debt figures immediately when the corresponding read grant is removed', () => {
  expect(render(true, true)).toContain('987654321');
  const debtOnly = render(false, true);
  expect(debtOnly).not.toContain('987654321');
  expect(debtOnly).toContain('3333');
  expect(debtOnly).toContain('Phải trả 0');
  expect(debtOnly).not.toContain('Còn phải');
  const cashOnly = render(true, false);
  expect(cashOnly).toContain('987654321');
  expect(cashOnly).not.toContain('3333');
});

it('opens debts from both debt cards while the daily cash card still opens the cash book', () => {
  const onOpen = vi.fn();
  const onOpenDebts = vi.fn();
  const tree = HomeManagementSummary({
    dependencies: {} as Parameters<typeof HomeManagementSummary>[0]['dependencies'],
    owner: false,
    cashSummary: { canReadCash: true, canReadDebts: true, onOpen, onOpenDebts },
    showPayables: true,
  });
  type Node = { type: unknown; props: { children?: unknown; onPress?: () => void } };
  const nodes = (value: unknown): Node[] =>
    Array.isArray(value)
      ? value.flatMap(nodes)
      : value && typeof value === 'object' && 'props' in value
        ? [value as Node, ...nodes((value as Node).props.children)]
        : [];
  const cards = nodes(tree);
  const debtCards = cards.filter((node) => node.type === BackOfficeMetricCard);
  expect(debtCards).toHaveLength(2);
  for (const card of debtCards) card.props.onPress?.();
  expect(onOpenDebts).toHaveBeenCalledTimes(2);
  expect(onOpen).not.toHaveBeenCalled();
  cards.find((node) => node.type === DailyCashSummaryCard)?.props.onPress?.();
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('uses white for the attention heading on a primary-colored surface', () => {
  const tree = HomeManagementSummary({
    dependencies: {} as Parameters<typeof HomeManagementSummary>[0]['dependencies'],
    owner: false,
    onInventory: () => {},
    attentionOnPrimary: true,
  });
  type Node = { type: unknown; props: { children?: unknown; color?: unknown } };
  const nodes = (value: unknown): Node[] =>
    Array.isArray(value)
      ? value.flatMap(nodes)
      : value && typeof value === 'object' && 'props' in value
        ? [value as Node, ...nodes((value as Node).props.children)]
        : [];
  const heading = nodes(tree).find((node) => text(node.props.children) === 'Cần quan tâm');

  expect(heading?.props.color).toBe('$surfaceWhite');
});

it.each([
  ['21,83 triệu đ', '0 đ'],
  ['21.825.531\u00a0₫', '350.000\u00a0₫'],
  ['₫21.8M', '₫-1.2M'],
  ['9,007,199,254,740,991₫', '-9.007.199.254.740.991 ₫'],
])('preserves the formatted amounts %s and %s when styling their numeric parts', (receivedValue, paidValue) => {
  const content = text(DailyCashSummaryCard({ receivedValue, paidValue, accountingDate: '31/10/2026' }), '');
  expect(content).toContain(receivedValue);
  expect(content).toContain(paidValue);
  expect(text(BackOfficeMetricCard({ kind: 'receivable', label: 'Phải thu', value: receivedValue }), '')).toContain(
    receivedValue,
  );
  expect(text(BackOfficeMetricCard({ kind: 'payable', label: 'Phải trả', value: paidValue }), '')).toContain(paidValue);
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
