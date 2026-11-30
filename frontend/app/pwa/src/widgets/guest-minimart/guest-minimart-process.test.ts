import * as React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

// The shop is called as a function: effects run only when a test runs them, and the one selection state holds what the
// guest picked. Everything that is not the process wiring is reduced to what the shop reads from it.
const fixture = vi.hoisted(() => ({
  selection: {} as Record<string, number>,
  effects: [] as (() => void)[],
  state: { pending: false, restored: true, input: null, order: null, storageUnavailable: false },
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof React>()),
  useEffect: (effect: () => void) => {
    fixture.effects.push(effect);
  },
  useRef: (initial: unknown) => ({ current: initial ?? null }),
  useSyncExternalStore: () => fixture.state,
  // The selection is the only state that starts as an empty object.
  useState: (initial: unknown) => [
    typeof initial === 'object' && initial !== null && Object.keys(initial).length === 0 ? fixture.selection : initial,
    vi.fn(),
  ],
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { kind: string }) =>
    options.kind === 'items'
      ? { data: [{ id: 'water' }] }
      : { data: { total: 13500 }, isFetching: false, isError: false, error: null, refetch: vi.fn() },
}));
vi.mock('@di/ui', () => ({
  ...Object.fromEntries(['Badge', 'Button', 'ShoppingCart', 'Text', 'XStack', 'YStack'].map((name) => [name, name])),
}));
vi.mock('@di/ui/cart-transfer.web', () => ({ CartTransfer: 'CartTransfer' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@repo/shared/api', () => ({ apiErrorCode: () => undefined }));
vi.mock('@repo/entities/guest-minimart', () => ({
  guestItemCollectionQueryOptions: () => ({ kind: 'items' }),
  guestOrderPreviewQueryOptions: () => ({ kind: 'preview' }),
  guestMinimartKeys: { items: () => [] },
}));
vi.mock('@repo/features/place-guest-order', () => ({
  guestCartIssues: () => [],
  mergeGuestSelection: (cart: object, selection: object) => ({ ...cart, ...selection }),
}));
vi.mock('@/shared/platform', () => ({ useElementSize: () => ({ ref: vi.fn() }) }));
vi.mock('@/shared/lib', () => ({
  describeRequestError: vi.fn(),
  formatPrice: String,
  useGuestText: () => ({ t: (key: string) => key, message: String, locale: 'vi' }),
}));
vi.mock('./minimart-catalog', () => ({ MinimartCatalog: 'MinimartCatalog' }));
vi.mock('./minimart-checkout', () => ({ MinimartCheckout: 'MinimartCheckout' }));
vi.mock('./order-recovery', () => ({ OrderRecovery: 'OrderRecovery' }));
vi.stubGlobal('React', React);

import { GuestMinimart } from './guest-minimart';
import type { GuestMinimartDependencies } from './types';

type Rendered = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const isRendered = (value: unknown): value is Rendered =>
  typeof value === 'object' && value !== null && 'props' in value;
const nodes = (value: unknown): Rendered[] =>
  Array.isArray(value) ? value.flatMap(nodes) : isRendered(value) ? [value, ...nodes(value.props.children)] : [];

const process = { shown: vi.fn(), begun: vi.fn() };
const onCartChange = vi.fn();

function shop(active = true) {
  const dependencies = {
    process,
    submission: { subscribe: vi.fn(), getState: vi.fn(), restore: vi.fn(async () => undefined), acknowledge: vi.fn() },
    completeCase: vi.fn(),
  } as unknown as GuestMinimartDependencies;
  const tree = GuestMinimart({
    dependencies,
    cart: {},
    onCartChange,
    onPending: vi.fn(),
    onViewServices: vi.fn(),
    active,
  });
  for (const effect of fixture.effects) effect();
  const origin = nodes(tree).find((node) => node.props['aria-live'] === 'polite');
  const add = nodes(origin).find((node) => typeof node.props.onPress === 'function');
  return { press: () => (add?.props.onPress as () => void)() };
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.effects.length = 0;
  fixture.selection = {};
});

it('opens the order case when the shop is shown, not while it is hidden', () => {
  shop(true);
  expect(process.shown).toHaveBeenCalledOnce();
  fixture.effects.length = 0;
  process.shown.mockClear();
  shop(false);
  expect(process.shown).not.toHaveBeenCalled();
});

it('tells the process the guest began when the first items go into the cart', () => {
  fixture.selection = { water: 2 };
  shop().press();
  expect(onCartChange).toHaveBeenCalledWith({ water: 2 });
  expect(process.begun).toHaveBeenCalledOnce();
});

it('tells the process nothing for an empty selection', () => {
  shop().press();
  expect(process.begun).not.toHaveBeenCalled();
});
