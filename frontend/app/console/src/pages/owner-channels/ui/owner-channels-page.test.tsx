vi.mock('@/shared/ui', () => ({ ConsoleDataTable: 'DataTable' }));
import * as React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
const feed = vi.hoisted(() => ({
  items: [
    { id: 'internal', name: 'Reception', taskId: null, checkoutReservationId: null, active: true, sortOrder: 1 },
    { id: 'checkout', name: 'Checkout', taskId: null, checkoutReservationId: 'stay', active: true, sortOrder: 2 },
    { id: 'task', name: 'Task', taskId: 'task', checkoutReservationId: null, active: true, sortOrder: 3 },
  ],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useMemo: (fn: () => unknown) => fn(),
  useEffect: () => undefined,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useMutation: () => ({ isPending: false }),
  useInfiniteQuery: () => ({ data: { pages: [{ items: feed.items }] }, isSuccess: true, hasNextPage: false }),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'Button',
      'Text',
      'YStack',
      'DataTable',
      'Input',
      'StatusPill',
      'Search',
      'Plus',
      'MessageSquareText',
      'CheckCircle',
      'Mic',
      'Send',
    ].map((n) => [n, n]),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({
  usePagination: (rows: unknown[]) => ({ rows }),
  surfaceStyles: {},
  StatCard: 'StatCard',
  Pagination: 'Pagination',
  DesktopOverlay: 'DesktopOverlay',
  CardActionsMenu: 'CardActionsMenu',
}));
vi.mock('@/widgets/channel-editor', () => ({ ChannelEditor: 'ChannelEditor' }));
vi.mock('@/shared/lib', () => ({ formatDateTime: String, requestError: String }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (s: string) => s, message: String, intl: 'vi-VN' }) }));
import { OwnerChannelsPage } from './owner-channels-page';
type Node = { type: unknown; props: { children?: unknown; rows?: { id: string }[] } };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
afterEach(() => vi.unstubAllGlobals());
it('lists only internal channels, excluding checkout chats from owner management', () => {
  vi.stubGlobal('React', React);
  const tree = OwnerChannelsPage({
    client: createHttpClient({ baseUrl: 'https://api.test' }),
    sessionScope: 'owner',
    accommodationId: 'hotel',
    timeZone: 'Asia/Ho_Chi_Minh',
    canManage: true,
  });
  expect(
    nodes(tree)
      .find((n) => n.type === 'DataTable')
      ?.props.rows?.map((row) => row.id),
  ).toEqual(['internal']);
});
