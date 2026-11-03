import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { FolioAccount } from '@repo/entities/folio';
import { createHttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  query: {} as { data?: { reviewedAt: string | null; policyCode: string | null }; isError?: boolean },
}));
vi.mock('@di/ui', () => ({ Button: 'Button', Text: 'Text', YStack: 'YStack' }));
vi.mock('@tanstack/react-query', async (original) => ({ ...(await original<object>()), useQuery: () => state.query }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key, intl: 'vi-VN' }) }));
import { FolioCheckoutNotice } from './folio-checkout-notice';
import { PendingServiceCashNotice } from './pending-service-cash-notice';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
beforeEach(() => {
  vi.stubGlobal('React', React);
  state.query = {};
});
afterEach(() => vi.unstubAllGlobals());

it('opens only service members when cash on a shared account needs handover', () => {
  const onOpenServices = vi.fn();
  const account = {
    folio: { pendingCashAmount: 27000 },
    rooms: [
      { reservationId: 'room-1', kinds: ['STAY'] },
      { reservationId: 'room-2', kinds: ['SERVICE'] },
      { reservationId: 'room-3', kinds: ['STAY', 'SERVICE'] },
    ],
  } as FolioAccount;
  const tree = nodes(PendingServiceCashNotice({ account, roomLabel: String, onOpenServices }));
  const actions = tree.filter((node) => node.type === 'Button');
  expect(actions).toHaveLength(2);
  actions.forEach((node) => (node.props.onPress as () => void)());
  expect(onOpenServices.mock.calls).toEqual([['room-2'], ['room-3']]);
  account.folio.pendingCashAmount = 0;
  expect(PendingServiceCashNotice({ account, roomLabel: String, onOpenServices })).toBeNull();
});

it.each([
  { reviewedAt: null, policyCode: null, isError: false, confirmed: false },
  { reviewedAt: '2026-11-17T00:00:00Z', policyCode: null, isError: false, confirmed: true },
  {
    reviewedAt: '2026-11-17T00:00:00Z',
    policyCode: 'BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED',
    isError: false,
    confirmed: false,
  },
  { reviewedAt: '2026-11-17T00:00:00Z', policyCode: null, isError: true, confirmed: false },
])(
  'shows confirmation only for a successfully read, reviewed departure ($confirmed)',
  ({ reviewedAt, policyCode, isError, confirmed }) => {
    state.query = { data: { reviewedAt, policyCode }, isError };
    const onOpenCheckout = vi.fn();
    const tree = nodes(
      FolioCheckoutNotice({
        dependencies: {
          client: createHttpClient({ baseUrl: 'https://api.test' }),
          sessionScope: 'staff',
          accommodationId: 'hotel',
          queryClient: new QueryClient(),
        },
        reservationId: 'room-2',
        onOpenCheckout,
      }),
    );
    expect(tree.some((node) => node.type === 'Text' && node.props.children === 'Chi phí trả phòng đã xác nhận.')).toBe(
      confirmed,
    );
    (tree.find((node) => node.type === 'Button')!.props.onPress as () => void)();
    expect(onOpenCheckout).toHaveBeenCalledOnce();
  },
);
