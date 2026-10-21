import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { guestCheckoutKeys, guestCheckoutStatusQueryOptions } from './guest-checkout-query';

describe('guest checkout status', () => {
  it("reads the stay's checkout back: null before it starts, then who started it", async () => {
    const responses = [
      () => new Response(null, { status: 204 }),
      () => Response.json({ initiatedAt: '2026-09-26T03:00:00Z', triggerSource: 'RECEPTION' }),
    ];
    const calls: { url: string; method?: string }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input, init) => {
        calls.push({ url: String(input), method: init?.method });
        return responses.shift()!();
      },
    });
    const options = guestCheckoutStatusQueryOptions({ client, sessionScope: 'stay-1' });
    expect(options.queryKey).toEqual(guestCheckoutKeys.status('stay-1'));
    expect(await new QueryClient().fetchQuery(options)).toBeNull();
    expect((await new QueryClient().fetchQuery(options))?.triggerSource).toBe('RECEPTION');
    expect(calls.every((call) => call.url === 'https://example.test/api/booking/guest/checkout-request')).toBe(true);
    expect(calls.every((call) => call.method === undefined || call.method === 'GET')).toBe(true);
  });
});
