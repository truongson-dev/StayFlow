import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const queries = vi.hoisted(() => ({
  items: {} as Record<string, unknown>,
  documents: {} as Record<string, unknown>,
  tab: 'low' as 'low' | 'drafts',
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useState: (value: unknown) => [value === 'low' ? queries.tab : value, vi.fn()],
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock('@di/ui/list-layout.native', () => ({ ListLayout: 'ListLayout' }));
vi.mock('../../../widgets/mobile-list-tabs', () => ({ MobileListTabs: 'MobileListTabs' }));
vi.mock('@di/ui/pager.native', () => ({
  Pagination: 'Pagination',
  usePagination: (rows: unknown[], size: number) => ({ rows, page: 0, size, total: rows.length, setPage: vi.fn() }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { kind: string }) => (options.kind === 'items' ? queries.items : queries.documents),
  useMutation: () => ({ isPending: false, isError: false, reset: vi.fn(), mutate: vi.fn() }),
}));
vi.mock('@repo/entities/inventory', () => ({
  catalogItemCollectionQueryOptions: () => ({ kind: 'items' }),
  inventoryDocumentCollectionQueryOptions: () => ({ kind: 'documents' }),
}));
vi.mock('@repo/features/post-inventory-document', () => ({ postInventoryDocumentMutationOptions: () => ({}) }));
vi.mock('@repo/shared/lib', () => ({ formatMoney: (value: number) => String(value) }));
vi.mock('@di/ui', () => ({
  Button: 'Button',
  Card: 'Card',
  Package: 'Package',
  Clipboard: 'Clipboard',
  EmptyState: 'EmptyState',
  StatusPill: 'StatusPill',
  SearchFilterBar: 'SearchFilterBar',
  InteractionRow: 'InteractionRow',
  LoadFailedState: 'LoadFailedState',
  LoadingSkeleton: 'LoadingSkeleton',
  Stack: 'Stack',
  Text: 'Text',
  ToastNotice: 'ToastNotice',
  XStack: 'XStack',
}));
vi.mock('../../../shared/lib', () => ({
  mobileDarkCardFrame: {},
  useMobileIconFrame: () => ({ color: 'currentColor', darkFrame: {} }),
  mobileListCardFrame: {},
  useMobileText: () => ({ t: (key: string) => key, errorText: (error: Error) => error.message, dateLocale: 'vi-VN' }),
}));
vi.mock('../../../widgets/home-back-office', () => ({ lowStockItems: (items: unknown[]) => items }));
import { InventoryPage } from './inventory-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
/** Renders the tree without a renderer: local components are called, mocked @di/ui elements are kept. */
const nodes = (value: unknown): Node[] => {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  if (typeof node.type === 'function') return nodes((node.type as (props: Node['props']) => unknown)(node.props));
  return [node, ...nodes(node.props.children)];
};
const failure = (refetch = vi.fn()) => ({
  isPending: false,
  isError: true,
  isSuccess: false,
  error: new Error('Mất kết nối'),
  data: undefined,
  refetch,
});
const render = (canReadDocuments = true) =>
  nodes(
    InventoryPage({
      dependencies: {} as Parameters<typeof InventoryPage>[0]['dependencies'],
      canReadDocuments,
    }),
  );

beforeEach(() => {
  queries.items = { isPending: false, isError: false, isSuccess: true, data: [] };
  queries.documents = { isPending: false, isError: false, isSuccess: true, data: [] };
  queries.tab = 'low';
});

it('keeps the open tab failed list explained with its own retry once the toast is dismissed (R7-console-02)', () => {
  const itemsRetry = vi.fn();
  const documentsRetry = vi.fn();
  queries.items = failure(itemsRetry);
  queries.documents = failure(documentsRetry);
  for (const [tab, message, retry] of [
    ['low', 'Chưa tải được hàng sắp hết.', itemsRetry],
    ['drafts', 'Chưa tải được phiếu nhập.', documentsRetry],
  ] as const) {
    queries.tab = tab;
    const tree = render();
    expect(tree.filter((node) => node.type === 'ToastNotice').map((toast) => toast.props.children)).toEqual([
      'Mất kết nối',
    ]);
    const states = tree.filter((node) => node.type === 'LoadFailedState');
    expect(states.map((state) => state.props.message)).toEqual([message]);
    (states[0]!.props.onRetry as () => void)();
    expect(retry).toHaveBeenCalledOnce();
  }
});

it('switches between low stock and draft receipts with tabs at the top', () => {
  const tabs = render().filter((node) => node.type === 'MobileListTabs');
  expect(tabs).toHaveLength(1);
  expect(tabs[0]!.props.value).toBe('low');
  expect((tabs[0]!.props.items as { value: string }[]).map((item) => item.value)).toEqual(['low', 'drafts']);
});

it('shows only low stock without tabs when the reader cannot see receipts', () => {
  queries.tab = 'drafts';
  const tree = render(false);
  expect(tree.some((node) => node.type === 'MobileListTabs')).toBe(false);
  expect(tree.some((node) => node.props.title === 'Hàng sắp hết')).toBe(false);
});

it('shows no failed state while the section loads normally', () => {
  expect(render().some((node) => node.type === 'LoadFailedState')).toBe(false);
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
