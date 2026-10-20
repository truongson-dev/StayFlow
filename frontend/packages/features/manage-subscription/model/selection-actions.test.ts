import { subscriptionKeys } from '@repo/entities/subscription';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  subscriptionSelectionSchema,
  subscriptionQuoteMutationOptions,
  subscriptionQuoteQueryOptions,
  subscriptionPurchaseQuoteMutationOptions,
  selectSubscriptionMutationOptions,
  submitSubscriptionRequestMutationOptions,
} from './selection-actions';
import { subscriptionRequestActionMutationOptions, subscriptionRequestActionSchema } from './request-actions';

const input = {
  subscriptionId: null,
  expectedRevision: null,
  planCode: 'BASE',
  optionCodes: ['SERVICES_STOCK'],
  accommodationIds: ['hotel'],
  months: 1 as const,
};
const quote = {
  token: 'server-quote',
  optionQuantities: {},
  capacityViolations: [],
  planCode: 'BASE',
  optionCodes: ['SERVICES_STOCK'],
  months: 1,
  amount: 1300,
  propertyLimit: 1,
  roomLimit: 20,
  staffLimit: 5,
  lines: [
    { code: 'BASE', name: 'Base', amount: 1000, quantity: 1 },
    { code: 'SERVICES_STOCK', name: 'Services', amount: 300, quantity: 1 },
  ],
  startsAt: '2026-10-27T00:00:00Z',
  expiresAt: '2026-11-27T00:00:00Z',
  replacedPlan: null,
};
function setup(fetcher: typeof fetch, getScope: () => string | null = () => 'session') {
  return {
    client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
    queryClient: new QueryClient(),
    sessionScope: 'session',
    getScope,
  };
}
describe('commercial selection', () => {
  it('uses the server quote and never sends a client amount or invented grants', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(quote)));
    const result = await subscriptionQuoteMutationOptions(setup(fetcher)).mutationFn!(
      { ...input, amount: 0, permissionCodes: ['all'] } as typeof input,
      {} as never,
    );
    expect(result).toEqual(quote);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual(input);
  });
  it('rejects duplicated choices mismatched revisions and unsupported terms', () => {
    for (const invalid of [
      { ...input, optionCodes: ['X', 'X'] },
      { ...input, accommodationIds: ['hotel', 'hotel'] },
      { ...input, expectedRevision: 'missing-id' },
      { ...input, months: 2 },
      { ...input, months: null },
    ]) {
      expect(subscriptionSelectionSchema.safeParse(invalid).success).toBe(false);
    }
  });
  it('does not retry or report success after a stale quote', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'SUBSCRIPTION_QUOTE_CHANGED' }), { status: 409 }));
    const options = selectSubscriptionMutationOptions(setup(fetcher));
    await expect(options.mutationFn!({ ...input, expectedQuote: 'stale' }, {} as never)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(options.retry).toBe(false);
  });
  it('blocks requests and late responses when the account session changes', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(quote)));
    await expect(
      subscriptionQuoteMutationOptions(setup(fetcher, () => null)).mutationFn!(input, {} as never),
    ).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    let calls = 0;
    await expect(
      subscriptionQuoteMutationOptions(setup(fetcher, () => (++calls === 1 ? 'session' : 'different'))).mutationFn!(
        input,
        {} as never,
      ),
    ).rejects.toThrow('Session changed');
  });
  it('invalidates cached entitlements after successful selection', async () => {
    const saved = {
      id: 'sub',
      ownerId: 'owner',
      planCode: 'BASE',
      revision: 'new',
      accommodationIds: ['hotel'],
      contractPropertyLimit: null,
      contractRoomLimit: null,
      contractStaffLimit: null,
      updatedAt: '2026-10-27T00:00:00Z',
      startsAt: '2026-10-27T00:00:00Z',
      expiresAt: '2026-11-27T00:00:00Z',
      configured: true,
      optionCodes: ['SERVICES_STOCK'],
      months: 1,
      agreedAmount: 1300,
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(saved)));
    const ctx = setup(fetcher);
    ctx.queryClient.setQueryData(['access', 'session', 'hotel'], { permissionCodes: [] });
    const oldQuoteKey = [...subscriptionKeys.quotes('session'), input];
    ctx.queryClient.setQueryData(oldQuoteKey, quote);
    const obsoleteRead = vi.fn(async () => {
      throw new Error('Old subscription revision');
    });
    const observer = new QueryObserver(ctx.queryClient, {
      queryKey: oldQuoteKey,
      queryFn: obsoleteRead,
      staleTime: Infinity,
    });
    const stop = observer.subscribe(() => undefined);
    expect(
      await selectSubscriptionMutationOptions(ctx).mutationFn!(
        { ...input, expectedQuote: 'server-quote' },
        {} as never,
      ),
    ).toEqual({ ...saved, optionQuantities: {} });
    expect(ctx.queryClient.getQueryState(['access', 'session', 'hotel'])?.isInvalidated).toBe(true);
    expect(obsoleteRead).not.toHaveBeenCalled();
    expect(observer.getCurrentResult().error).toBeNull();
    stop();
    ctx.queryClient.clear();
  });
  it('every purchase buys months and the server decides whether it renews or replaces the plan', () => {
    const owned = { ...input, subscriptionId: 'sub', expectedRevision: 'rev', months: 3 as const };
    expect(subscriptionSelectionSchema.parse(owned)).toEqual(owned);
    expect(subscriptionSelectionSchema.parse({ ...owned, operation: 'CHANGE' })).toEqual(owned);
  });
  it('reads the plan a purchase would replace from the quote', async () => {
    const replacing = { ...quote, replacedPlan: { code: 'TRIAL', name: 'Dùng thử' } };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(replacing)));
    expect(
      await subscriptionQuoteMutationOptions(setup(fetcher)).mutationFn!(
        { ...input, subscriptionId: 'sub', expectedRevision: 'rev' },
        {} as never,
      ),
    ).toEqual(replacing);
  });
});

const request = {
  id: 'request',
  ownerId: 'owner',
  agencyId: 'agency',
  accommodationIds: ['hotel'],
  subscriptionId: null,
  operation: 'RENEW',
  planCode: 'BASE',
  optionCodes: ['SERVICES_STOCK'],
  months: 1,
  quotedAmount: 1300,
  status: 'PENDING_AGENCY',
  revision: 'r1',
  createdAt: '2026-10-29T00:00:00Z',
  updatedAt: '2026-10-29T00:00:00Z',
  forwardedAt: null,
  forwardNote: null,
  decidedAt: null,
  rejectReason: null,
  agreedAmount: null,
};
describe('subscription requests', () => {
  it('an Owner submits the quoted configuration as a request, never a direct selection', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(request), { status: 201 }));
    expect(
      await submitSubscriptionRequestMutationOptions(setup(fetcher)).mutationFn!(
        { ...input, expectedQuote: 'server-quote' },
        {} as never,
      ),
    ).toEqual({ ...request, optionQuantities: {} });
    expect(String(fetcher.mock.calls[0]![0])).toBe('https://example.test/api/subscriptions/requests');
    expect(fetcher.mock.calls[0]![1]?.method).toBe('POST');
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ ...input, expectedQuote: 'server-quote' });
  });
  it('each step posts only its own fields and a rejection needs a reason', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify(request)));
    const options = subscriptionRequestActionMutationOptions(setup(fetcher));
    await options.mutationFn!(
      { kind: 'forward', requestId: 'request', expectedRevision: 'r1', note: '  ' },
      {} as never,
    );
    expect(String(fetcher.mock.calls[0]![0])).toBe('https://example.test/api/subscriptions/requests/request/forward');
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ expectedRevision: 'r1', text: null });
    await options.mutationFn!(
      { kind: 'reject', requestId: 'request', expectedRevision: 'r1', reason: ' Sai gói ' },
      {} as never,
    );
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({ expectedRevision: 'r1', text: 'Sai gói' });
    expect(
      subscriptionRequestActionSchema.safeParse({
        kind: 'reject',
        requestId: 'request',
        expectedRevision: 'r1',
        reason: ' ',
      }).success,
    ).toBe(false);
    expect(
      subscriptionRequestActionSchema.safeParse({
        kind: 'activate',
        requestId: 'request',
        expectedRevision: 'r1',
        agreedAmount: 1.5,
      }).success,
    ).toBe(false);
    expect(options.retry).toBe(false);
  });
});

describe('automatic quotes', () => {
  it('debounces the query and never publishes an old response over a newer selection', async () => {
    let resolveOld!: (response: Response) => void;
    const old = new Promise<Response>((resolve) => {
      resolveOld = resolve;
    });
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      return body.months === 1 ? old : new Response(JSON.stringify({ ...quote, token: 'new-quote', months: 3 }));
    });
    const ctx = setup(fetcher);
    const observed: string[] = [];
    const observer = new QueryObserver(ctx.queryClient, subscriptionQuoteQueryOptions(ctx, input));
    const stop = observer.subscribe((result) => {
      if (result.data) observed.push(result.data.token);
    });
    try {
      expect(fetcher).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
      observer.setOptions(subscriptionQuoteQueryOptions(ctx, { ...input, months: 3 }));
      await vi.waitFor(() => expect(observer.getCurrentResult().data?.token).toBe('new-quote'));
      resolveOld(new Response(JSON.stringify({ ...quote, token: 'old-quote' })));
      await old;
      expect(observed).not.toContain('old-quote');
      expect(observer.getCurrentResult().data?.months).toBe(3);
    } finally {
      stop();
      ctx.queryClient.clear();
    }
  });
  it('sends quantities and reports precise server capacity errors on an explicit purchase press', async () => {
    const issue = { resource: 'rooms', used: 30, limit: 20 };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ ...quote, capacityViolations: [issue] })));
    const ctx = setup(fetcher);
    const purchase = subscriptionPurchaseQuoteMutationOptions(ctx);
    await expect(
      ctx.queryClient
        .getMutationCache()
        .build(ctx.queryClient, purchase)
        .execute({ ...input, optionCodes: ['CAPACITY_ROOMS'], optionQuantities: { CAPACITY_ROOMS: 3 } }),
    ).rejects.toMatchObject({ error: { code: 'SUBSCRIPTION_CAPACITY_EXCEEDED', params: issue } });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).optionQuantities).toEqual({ CAPACITY_ROOMS: 3 });
    expect(purchase.retry).toBe(false);
  });
  it('a deadline abort settles the preview as a visible error without retries', async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Timed out', 'AbortError')), {
            once: true,
          });
        }),
    );
    const ctx = setup(fetcher);
    try {
      const pending = ctx.queryClient.fetchQuery(subscriptionQuoteQueryOptions(ctx, input));
      const failed = expect(pending).rejects.toMatchObject({ error: { kind: 'aborted' } });
      await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
      deadline.abort();
      await failed;
      expect(timeout).toHaveBeenCalledWith(15000);
      expect(fetcher).toHaveBeenCalledOnce();
    } finally {
      timeout.mockRestore();
      ctx.queryClient.clear();
    }
  });
});
