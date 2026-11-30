import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  cancelReservationCheckoutMutationOptions,
  checkoutReservationMutationOptions,
  reservationCheckoutExtrasDraft,
  reservationCheckoutInspectionMutationOptions,
  reservationCheckoutInvoicePrintedMutationOptions,
} from './index';
const progress = {
  reservationId: 'stay',
  state: 'PAYMENT_REQUIRED',
  folioId: 'folio',
  balance: null,
  inspectionTaskId: null,
};
describe('native reservation departure', () => {
  it('restores only the selected stay extras in numeric source order with captured tax treatment', () => {
    const extra = (id: string, refId: string, vatPercent: number | null) => ({
      id,
      refId,
      refType: 'ROOM_CHECKOUT_EXTRA',
      originReservationId: 'stay',
      type: 'EXTRA' as const,
      description: id,
      quantity: 2,
      unitAmount: 100,
      amount: 200,
      vatPercent,
      vatAmount: 0,
      createdBy: null,
      createdAt: '2026-10-21T04:00:00Z',
      updatedAt: '2026-10-21T04:00:00Z',
    });
    expect(
      reservationCheckoutExtrasDraft(
        { charges: [extra('tenth', 'stay:10', 10), extra('foreign', 'other:1', null), extra('first', 'stay:1', null)] },
        'stay',
      ),
    ).toEqual([
      { key: 'first', description: 'first', quantity: '2', unitAmount: '100', vat: 'NONE' },
      { key: 'tenth', description: 'tenth', quantity: '2', unitAmount: '100', vat: 'FULL_RATE' },
    ]);
  });
  it('preserves absent extras and sends an explicit empty replacement only on request', async () => {
    const bodies: Record<string, unknown>[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return Response.json(progress);
      },
    });
    const queryClient = new QueryClient();
    const observer = new MutationObserver(
      queryClient,
      checkoutReservationMutationOptions({ client, queryClient, sessionScope: 's', accommodationId: 'hotel' }),
    );
    expect((await observer.mutate({ reservationId: 'stay' })).balance).toBeNull();
    await observer.mutate({ reservationId: 'stay', extras: [] });
    expect(bodies).toEqual([{}, { extras: [] }]);
    queryClient.clear();
  });
  it('sends the inspection choice as a bodyless POST to its own step and rejects any other choice', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        calls.push({ url: String(url), body: init?.body });
        return Response.json({
          ...progress,
          state: 'INSPECTION_PENDING',
          inspectionRequired: true,
          inspectionCompletedAt: null,
          reviewNote: null,
          reviewedAt: null,
          reviewVersion: 0,
          policyCode: null,
          policyParams: {},
        });
      },
    });
    const queryClient = new QueryClient();
    const options = reservationCheckoutInspectionMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
    });
    expect(options.retry).toBe(false);
    const observer = new MutationObserver(queryClient, options);
    await observer.mutate({ reservationId: 'stay', choice: 'requested' });
    await observer.mutate({ reservationId: 'stay', choice: 'skipped' });
    expect(calls.map((call) => call.url.replace(/^.*\/reservations/, ''))).toEqual([
      '/stay/checkout/inspection-requested',
      '/stay/checkout/inspection-skipped',
    ]);
    expect(calls.every((call) => call.body === undefined)).toBe(true);
    await expect(observer.mutate({ reservationId: 'stay', choice: 'confirmed' } as never)).rejects.toThrow();
    expect(calls).toHaveLength(2);
    queryClient.clear();
  });
  it('maps cancellation 204 to void without a JSON body or automatic retry', async () => {
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (_url, init) => {
        calls++;
        expect(init?.body).toBeUndefined();
        return new Response(null, { status: 204 });
      },
    });
    const queryClient = new QueryClient();
    const options = cancelReservationCheckoutMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
    });
    expect(options.retry).toBe(false);
    expect(await new MutationObserver(queryClient, options).mutate({ reservationId: 'stay' })).toBeUndefined();
    expect(calls).toBe(1);
    queryClient.clear();
  });
  it('tells the server the invoice was printed with a bodyless POST to its own step', async () => {
    const calls: { url: string; method: string | undefined; body: unknown }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        calls.push({ url: String(url), method: init?.method, body: init?.body });
        return new Response(null, { status: 204 });
      },
    });
    const queryClient = new QueryClient();
    const options = reservationCheckoutInvoicePrintedMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
    });
    expect(options.retry).toBe(false);
    await new MutationObserver(queryClient, options).mutate({ reservationId: 'stay' });
    expect(calls.map((call) => [call.method, call.url.replace(/^.*\/reservations/, ''), call.body])).toEqual([
      ['POST', '/stay/checkout/invoice-printed', undefined],
    ]);
    queryClient.clear();
  });
  it('rejects unexpected cancellation response bodies rather than accepting a false success', async () => {
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher: async () => Response.json(progress) });
    const queryClient = new QueryClient();
    const options = cancelReservationCheckoutMutationOptions({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'hotel',
    });
    await expect(new MutationObserver(queryClient, options).mutate({ reservationId: 'stay' })).rejects.toThrow();
    queryClient.clear();
  });
});
