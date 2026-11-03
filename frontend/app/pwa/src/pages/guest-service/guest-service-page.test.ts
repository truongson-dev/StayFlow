import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createGuestOrderSubmission } from '@repo/features/place-guest-order';

// A minimal hook store: setters survive into the next render, so a test moves through real page transitions.
const hooks = vi.hoisted(() => ({ cursor: 0, values: new Map<number, unknown>() }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!hooks.values.has(index)) hooks.values.set(index, typeof initial === 'function' ? initial() : initial);
    return [hooks.values.get(index), (value: unknown) => hooks.values.set(index, value)];
  },
  useRef: (current: unknown) => ({ current }),
  useEffect: () => undefined,
  useCallback: (callback: unknown) => callback,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({}),
  useMutation: () => ({}),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['MessageSquareText', 'MobileTabBar', 'ToastNotice', 'Package', 'LogOut', 'Text', 'YStack'].map((name) => [
      name,
      name,
    ]),
  ),
);
vi.mock('@repo/entities/notification', () => ({ resolveGuestPushNotification: vi.fn() }));
vi.mock('@repo/entities/booking', () => ({ guestCheckoutStatusQueryOptions: () => ({}) }));
vi.mock('@repo/features/request-guest-checkout', () => ({
  guestCheckoutFailure: vi.fn(),
  requestGuestCheckoutMutationOptions: () => ({}),
}));
vi.mock('@repo/features/manage-guest-web-push', () => ({ acknowledgeGuestMessagesMutationOptions: () => ({}) }));
vi.mock('@/shared/platform', () => ({ useDocumentVisible: () => true, observeGuestPushOpen: vi.fn() }));
vi.mock('@/shared/lib', () => ({ describeRequestError: vi.fn(), useGuestText: () => ({ t: (key: string) => key }) }));
vi.mock('@/widgets/guest-checkout', () => ({ GuestCheckout: 'GuestCheckout' }));
vi.mock('@/widgets/guest-minimart', () => ({ GuestMinimart: 'GuestMinimart' }));
vi.mock('@/widgets/guest-requests', () => ({
  GuestConversation: 'GuestConversation',
  RequestForm: 'RequestForm',
  RequestList: 'RequestList',
  RequestDetail: 'RequestDetail',
}));
vi.stubGlobal('React', React);

import { GuestServicePage } from './guest-service-page';

type Rendered = {
  type: unknown;
  props: {
    children?: unknown;
    id?: string;
    display?: string;
    value?: string;
    disabled?: boolean;
    options?: { value: string }[];
    onValueChange?: (value: string) => void;
    onPending?: (pending: boolean) => void;
  };
};
const isRendered = (value: unknown): value is Rendered =>
  typeof value === 'object' && value !== null && 'props' in value;
const nodes = (value: unknown): Rendered[] =>
  Array.isArray(value) ? value.flatMap(nodes) : isRendered(value) ? [value, ...nodes(value.props.children)] : [];

const dependencies = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'guest-1',
  accommodationId: 'hotel',
  multipart: { build: vi.fn(async () => new FormData()) },
  getSessionScope: () => 'guest-1',
  getScope: () => 'guest-1',
};
const minimart = {
  ...dependencies,
  startCase: vi.fn(),
  completeCase: vi.fn(),
  process: { shown: vi.fn(), begun: vi.fn() },
  submission: createGuestOrderSubmission({
    storage: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
    accommodationId: 'hotel',
    reservationId: 'stay',
    createKey: () => 'key',
    place: vi.fn(),
  }),
};

function render(shop: typeof minimart | null) {
  hooks.cursor = 0;
  const tree = nodes(
    GuestServicePage({
      dependencies,
      minimart: shop,
      reservationId: 'stay',
      submission: {
        pending: false,
        error: null,
        detail: null,
        createdId: null,
        submit: vi.fn(),
        reset: vi.fn(),
      },
      requestProcess: { shown: vi.fn(), begun: vi.fn(), back: vi.fn() },
      downloadAttachment: vi.fn(),
      loadAttachment: vi.fn(),
      subscribeChannel: vi.fn(),
    }),
  );
  const bar = tree.find((node) => node.type === 'MobileTabBar')?.props;
  return {
    bar,
    tabs: bar?.options?.map((option) => option.value),
    shop: tree.find((node) => node.type === 'GuestMinimart'),
    shopPanel: tree.find((node) => node.props.id === 'guest-panel-store'),
    servicePanel: tree.find((node) => node.props.id === 'guest-panel-services'),
  };
}

beforeEach(() => hooks.values.clear());

it('offers the shop to a native hotel between services and checkout', () => {
  const page = render(minimart);
  expect(page.tabs).toEqual(['service', 'minimart', 'checkout']);
  expect(page.shop).toBeDefined();
  expect(page.shopPanel).toBeDefined();
});

it('gives a hotel on an external PMS no shop tab, panel or catalog, and keeps its other destinations', () => {
  const page = render(null);
  expect(page.tabs).toEqual(['service', 'checkout']);
  expect(page.shop).toBeUndefined();
  expect(page.shopPanel).toBeUndefined();
  expect(page.bar?.value).toBe('service');
});

it('returns an open shop to services without a stuck lock when the hotel leaves native PMS mid-order', () => {
  render(minimart).bar?.onValueChange?.('minimart');
  render(minimart).shop?.props.onPending?.(true);
  const placing = render(minimart);
  expect(placing.bar).toMatchObject({ value: 'minimart', disabled: true });

  const moved = render(null);
  expect(moved.bar).toMatchObject({ value: 'service', disabled: false });
  expect(moved.servicePanel?.props.display).toBe('flex');
});
