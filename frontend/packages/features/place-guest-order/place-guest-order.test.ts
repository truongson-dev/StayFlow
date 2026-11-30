import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { guestMinimartKeys, type GuestItem, type GuestOrder } from '@repo/entities/guest-minimart';
import { taskKeys } from '@repo/entities/task';
import {
  changeGuestCart,
  guestOrderDraft,
  guestOrderIntentKey,
  placeGuestOrderMutationOptions,
  placeGuestOrderRequest,
} from './index';

const processCase = { caseId: 'case-1' };
const order = {
  id: 'o1',
  code: 'SO26-0001',
  type: 'FNB',
  status: 'NEW',
  settlement: 'ROOM',
  taskId: 't1',
  total: 44000,
  note: 'Ít đá',
  items: [{ itemId: 'cola', itemName: 'Coca', qty: 2, unitPrice: 22000, lineTotal: 44000 }],
  servedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-10-03T01:00:00Z',
};
const input = {
  settlement: 'ROOM' as const,
  note: ' Ít đá ',
  items: [{ itemId: 'cola', qty: 2 }],
  idempotencyKey: 'key-1',
};
const goods = (change: Partial<GuestItem> = {}): GuestItem => ({
  id: 'cola',
  name: 'Coca',
  type: 'GOODS',
  group: 'MINIBAR',
  unit: 'lon',
  price: 22000,
  remaining: null,
  ...change,
});

function setup(response: () => Response, scope: () => string | null = () => 'guest-1') {
  const calls: { url: string; method?: string; key: string | null; body: unknown }[] = [];
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const startCase = vi.fn(async () => processCase);
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method,
        key: new Headers(init?.headers).get('Idempotency-Key'),
        body: JSON.parse(String(init?.body)),
      });
      return response();
    },
  });
  const options = placeGuestOrderMutationOptions({
    client,
    queryClient,
    sessionScope: 'guest-1',
    getScope: scope,
    accommodationId: 'h',
    startCase,
  });
  return { calls, invalidate, startCase, queryClient, place: () => options.mutationFn!(input, undefined as never) };
}

describe('place guest order', () => {
  it('opens a case, posts the order with its key and refreshes the minimart and the requests', async () => {
    const { calls, invalidate, startCase, place } = setup(() => Response.json(order, { status: 201 }));
    expect((await place()).taskId).toBe('t1');
    expect(startCase).toHaveBeenCalledOnce();
    expect(calls).toEqual([
      {
        url: 'https://test.invalid/api/inventory/accommodations/h/guest/orders',
        method: 'POST',
        key: 'key-1',
        body: { settlement: 'ROOM', items: [{ itemId: 'cola', qty: 2 }], note: 'Ít đá', ...processCase },
      },
    ]);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      guestMinimartKeys.scope('guest-1', 'h'),
      taskKeys.lists('guest-1', 'h'),
    ]);
  });

  it('re-reads the catalog when the stock it showed ran short', async () => {
    const { invalidate, place } = setup(() =>
      Response.json({ code: 'INVENTORY_ORDER_STOCK_SHORT', message: 'short', params: { stock: 1 } }, { status: 409 }),
    );
    await expect(place()).rejects.toMatchObject({ error: { code: 'INVENTORY_ORDER_STOCK_SHORT' } });
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      guestMinimartKeys.items('guest-1', 'h'),
    ]);
  });

  it('upserts the confirmed order before refreshing, preserving earlier rows and deduplicating retries', async () => {
    const { queryClient, invalidate, place } = setup(() => Response.json(order, { status: 201 }));
    const key = guestMinimartKeys.orders('guest-1', 'h');
    const confirmed = { ...order, status: 'NEW' as const, settlement: 'ROOM' as const } satisfies GuestOrder;
    const earlier = { ...confirmed, id: 'earlier', code: 'SO26-0000' };
    queryClient.setQueryData(key, [earlier, { ...confirmed, status: 'PREPARING' }]);
    invalidate.mockImplementation(async () => {
      expect(queryClient.getQueryData(key)).toEqual([confirmed, earlier]);
    });
    await place();
    await place();
    expect(queryClient.getQueryData(key)).toEqual([confirmed, earlier]);
  });

  it('keeps a successful response in an active order list when its refetch fails', async () => {
    const { queryClient, place } = setup(() => Response.json(order, { status: 201 }));
    const key = guestMinimartKeys.orders('guest-1', 'h');
    const read = vi.fn(async (): Promise<GuestOrder[]> => {
      throw new Error('List offline');
    });
    queryClient.setQueryData(key, []);
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: read,
      retry: false,
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => {});
    try {
      expect((await place()).id).toBe('o1');
      expect(read).toHaveBeenCalledOnce();
      expect(observer.getCurrentResult().error?.message).toBe('List offline');
      expect(queryClient.getQueryData(key)).toEqual([order]);
    } finally {
      unsubscribe();
      queryClient.clear();
    }
  });

  it('stops before opening a case once the guest session changed', async () => {
    const { calls, startCase, place } = setup(
      () => Response.json(order),
      () => null,
    );
    await expect(place()).rejects.toThrow('Session changed');
    expect([startCase.mock.calls.length, calls.length]).toEqual([0, 0]);
  });

  it('does not insert an old session response into the order cache', async () => {
    let scopeChecks = 0;
    const { queryClient, invalidate, place } = setup(
      () => Response.json(order),
      () => (++scopeChecks < 3 ? 'guest-1' : null),
    );
    const key = guestMinimartKeys.orders('guest-1', 'h');
    queryClient.setQueryData(key, []);
    await expect(place()).rejects.toThrow('Session changed');
    expect(queryClient.getQueryData(key)).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('leaves a blank note out and refuses an empty cart', () => {
    expect(placeGuestOrderRequest({ ...input, note: '  ' }, processCase).json).toEqual({
      settlement: 'ROOM',
      items: [{ itemId: 'cola', qty: 2 }],
      ...processCase,
    });
    expect(() => placeGuestOrderRequest({ ...input, items: [] }, processCase)).toThrow();
    expect(() => placeGuestOrderRequest({ ...input, note: 'x'.repeat(501) }, processCase)).toThrow();
  });

  it('keeps one key per ordering intent and makes a new one once the order changes', () => {
    let next = 0;
    const createKey = () => `key-${(next += 1)}`;
    const first = guestOrderIntentKey(null, input, createKey);
    const retry = guestOrderIntentKey(first, { ...input, note: 'Ít đá' }, createKey);
    const more = { ...input, items: [{ itemId: 'cola', qty: 3 }] };
    const edited = guestOrderIntentKey(retry, more, createKey);
    const settled = guestOrderIntentKey(edited, { ...more, settlement: 'CASH' }, createKey);
    expect([first.key, retry.key, edited.key, settled.key]).toEqual(['key-1', 'key-1', 'key-2', 'key-3']);
  });

  it('keeps the confirmed-price retry key until the expected total changes', () => {
    let next = 0;
    const createKey = () => `key-${(next += 1)}`;
    const legacy = guestOrderIntentKey(null, input, createKey);
    expect(guestOrderIntentKey(legacy, { ...input, expectedTotal: undefined }, createKey)).toBe(legacy);
    const quoted = guestOrderIntentKey(legacy, { ...input, expectedTotal: 44000 }, createKey);
    expect(guestOrderIntentKey(quoted, { ...input, expectedTotal: 44000, note: 'Ít đá' }, createKey)).toBe(quoted);
    const repriced = guestOrderIntentKey(quoted, { ...input, expectedTotal: 44001 }, createKey);
    expect([legacy.key, quoted.key, repriced.key]).toEqual(['key-1', 'key-2', 'key-3']);
    expect(placeGuestOrderRequest({ ...input, expectedTotal: 44001 }, processCase).json).toMatchObject({
      expectedTotal: 44001,
    });
  });

  it('prices the cart and keeps goods within their known stock', () => {
    const spa = goods({ id: 'spa', type: 'SERVICE', group: 'SPA', price: 300000 });
    const low = goods({ remaining: 2 });
    let cart = changeGuestCart({}, low, 1);
    cart = changeGuestCart(cart, low, 5);
    cart = changeGuestCart(cart, spa, 1);
    expect(cart).toEqual({ cola: 2, spa: 1 });
    expect(changeGuestCart(cart, spa, -1)).toEqual({ cola: 2 });
    const draft = guestOrderDraft({ ...cart, gone: 4 }, [low, spa]);
    expect([draft.items, draft.count, draft.total]).toEqual([
      [
        { itemId: 'cola', qty: 2 },
        { itemId: 'spa', qty: 1 },
      ],
      3,
      344000,
    ]);
    expect(guestOrderDraft(cart, [goods({ remaining: 1 })]).items).toEqual([{ itemId: 'cola', qty: 1 }]);
  });
});
