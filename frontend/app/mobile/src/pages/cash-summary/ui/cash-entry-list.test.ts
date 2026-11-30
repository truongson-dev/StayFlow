import { beforeEach, expect, it, vi } from 'vitest';
import { useQuery } from '@tanstack/react-query';
import { cashEntrySchema, type CashBookDependencies, type CashEntry } from '@repo/entities/cash-book';

const state = vi.hoisted(() => ({
  data: undefined as CashEntry[] | undefined,
  isPending: false,
  isError: false,
  error: null as Error | null,
  refetch: vi.fn(),
}));
vi.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: vi.fn((options: unknown) => {
    void options;
    return state;
  }),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Card',
      'Clipboard',
      'EmptyState',
      'LoadFailedState',
      'LoadingSkeleton',
      'LogIn',
      'LogOut',
      'Stack',
      'StatusPill',
      'Text',
      'ToastNotice',
      'Wallet',
      'XStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/pager.native', () => ({
  Pagination: 'Pagination',
  usePagination: (items: readonly CashEntry[], size: number) => ({
    rows: items.slice(0, size),
    page: 0,
    total: items.length,
    size,
    setPage: vi.fn(),
  }),
}));
vi.mock('../../../widgets/home-back-office', () => ({
  CashDirectionIcon: 'CashDirectionIcon',
  SummaryMoney: ({ value }: { value: string }) => value,
}));
vi.mock('../../../shared/lib', () => ({
  developmentPreviewEnabled: false,
  mobileDarkCardFrame: {},
  useMobileIconFrame: () => ({ color: 'currentColor', darkFrame: {} }),
  mobileListCardFrame: {},
  markText: (key: string) => key,
  formatMobileMoney: (amount: number, locale: string) => `${new Intl.NumberFormat(locale).format(amount)} đ`,
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) =>
      key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
    errorText: () => 'Request failed',
    dateLocale: 'vi-VN',
    formatClock: () => '09:15',
  }),
}));
import { CashEntryList } from './cash-entry-list';

type Node = { type: unknown; props: { children?: unknown; message?: string; onRetry?: () => void } };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  if (typeof node.type === 'function') return nodes(node.type(node.props));
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join('');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (!value || typeof value !== 'object' || !('props' in value)) return '';
  const node = value as Node;
  return typeof node.type === 'function' ? text(node.type(node.props)) : text(node.props.children);
}
const dependencies = { client: {}, sessionScope: 'session', accommodationId: 'hotel' } as CashBookDependencies;
const render = (businessDate = '2026-10-31') => CashEntryList({ dependencies, businessDate });
const entry = (id: string, patch: Partial<CashEntry> = {}): CashEntry =>
  cashEntrySchema.parse({
    id,
    shiftId: null,
    businessDate: '2026-10-31',
    direction: 'IN',
    group: 'ROOM_PAYMENT',
    amount: 20550531,
    method: 'CASH',
    refType: 'PAYMENT',
    refId: 'payment',
    note: null,
    status: 'POSTED',
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
    voidOfId: null,
    createdBy: null,
    createdAt: '2026-11-01T02:15:00Z',
    ...patch,
  });

beforeEach(() => {
  vi.clearAllMocks();
  state.data = undefined;
  state.isPending = false;
  state.isError = false;
  state.error = null;
});

it('scopes entries to the displayed accounting date, independently of the entry timestamp', () => {
  state.data = [entry('receipt')];
  render();
  const first = vi.mocked(useQuery).mock.calls[0]![0];
  expect(first.queryKey).toEqual([
    'cash-book',
    'session',
    'hotel',
    'entries',
    { from: '2026-10-31', to: '2026-10-31' },
  ]);
  render('2026-11-01');
  const next = vi.mocked(useQuery).mock.calls[1]![0];
  expect(next.queryKey).toEqual(['cash-book', 'session', 'hotel', 'entries', { from: '2026-11-01', to: '2026-11-01' }]);
});

it('shows separate receipts and payments, signed amounts, notes and payment methods', () => {
  state.data = [
    entry('receipt'),
    entry('payment', {
      direction: 'OUT',
      group: 'OTHER_OUT',
      amount: 350000,
      method: 'BANK_TRANSFER',
      refType: null,
      refId: null,
      note: 'Mua đồ dùng lễ tân',
    }),
  ];
  const content = text(render());
  expect(content).toContain('2 giao dịch');
  expect(content).toContain('Tiền phòng');
  expect(content).toContain('+20.550.531 đ');
  expect(content).toContain('−350.000 đ');
  expect(content).toContain('Mua đồ dùng lễ tân');
  expect(content).toContain('Thu · 09:15 · Tiền mặt');
  expect(content).toContain('Chi · 09:15 · Chuyển khoản');
  expect(content).not.toContain('undefined');
});

it('keeps cancellation and reversal lines visible and identifies their status', () => {
  state.data = [
    entry('voided', { status: 'VOID', voidReason: 'Ghi nhầm số tiền' }),
    entry('reversal', { direction: 'OUT', refType: 'CASH_ENTRY_VOID', refId: 'voided', voidOfId: 'voided' }),
  ];
  const content = text(render());
  expect(content).toContain('2 giao dịch');
  expect(content).toContain('Đã hủy');
  expect(content).toContain('Lý do hủy: Ghi nhầm số tiền');
  expect(content).toContain('Phiếu đảo');
});

it('shows an empty state only after the list loads, not while loading or after a failed request', () => {
  state.isPending = true;
  expect(nodes(render()).some((node) => node.type === 'LoadingSkeleton')).toBe(true);
  expect(text(render())).not.toContain('Ngày này chưa có khoản thu chi nào.');
  state.isPending = false;
  state.isError = true;
  state.error = new Error('offline');
  const failed = nodes(render());
  expect(text(render())).not.toContain('Ngày này chưa có khoản thu chi nào.');
  failed.find((node) => node.type === 'LoadFailedState')!.props.onRetry!();
  expect(state.refetch).toHaveBeenCalledOnce();
  state.isError = false;
  state.data = [];
  expect(text(render())).toContain('Ngày này chưa có khoản thu chi nào.');
});

it('retains cached rows when a refresh fails and counts the full collection before paging', () => {
  state.data = Array.from({ length: 21 }, (_, index) => entry(`receipt-${index}`));
  state.isError = true;
  state.error = new Error('offline');
  const tree = render();
  expect(text(tree)).toContain('21 giao dịch');
  expect(nodes(tree).filter((node) => node.type === 'CashDirectionIcon')).toHaveLength(20);
  expect(nodes(tree).some((node) => node.type === 'LoadFailedState')).toBe(false);
  expect(nodes(tree).some((node) => node.type === 'ToastNotice')).toBe(true);
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
