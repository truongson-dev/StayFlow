import { expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { businessDayKeys } from '@repo/entities/business-day';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { closeBusinessDayMutationOptions } from './index';

const closed = {
  id: 'd',
  accommodationId: 'hotel',
  businessDate: '2026-10-10',
  openedAt: '2026-10-10T03:00:00Z',
  closedAt: '2026-10-11T03:00:00Z',
  closedByActorType: 'OWNER',
  closedByActorId: 'owner',
  note: null,
};
const deps = (fetcher: typeof fetch) => ({
  client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
  queryClient: new QueryClient(),
  sessionScope: 'session',
  accommodationId: 'hotel',
});

it('keeps the confirmed date on retry when a lost response cannot be verified and sends optional note without a body', async () => {
  const calls: { url: string; body: unknown }[] = [];
  const d = deps(async (url, options) => {
    calls.push({ url: String(url), body: options?.body });
    if (calls.length === 1) throw new TypeError('Connection lost');
    if (calls.length === 2) return Response.json({ code: 'FINANCE_NOT_FOUND' }, { status: 404 });
    return Response.json(closed);
  });
  const input = { date: '2026-10-10', note: 'Chốt ngày' };
  const mutation = closeBusinessDayMutationOptions(d);
  await expect(mutation.mutationFn!(input, {} as never)).rejects.toBeDefined();
  await expect(mutation.mutationFn!(input, {} as never)).resolves.toEqual(closed);
  expect(calls).toHaveLength(3);
  expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
    '/api/finance/accommodations/hotel/business-days/2026-10-10/close',
    '/api/finance/accommodations/hotel/business-days/2026-10-10',
    '/api/finance/accommodations/hotel/business-days/2026-10-10/close',
  ]);
  expect(new URL(calls[0]!.url).searchParams.get('note')).toBe('Chốt ngày');
  expect(calls.every((c) => c.body === undefined)).toBe(true);
  expect(mutation.retry).toBe(false);
});

it('verifies a retained receipt after a lost POST response without sending another close command', async () => {
  const requests: { path: string; method: string }[] = [];
  const d = deps(async (url, init) => {
    requests.push({ path: new URL(String(url)).pathname, method: init?.method ?? 'GET' });
    if (requests.length === 1) throw new TypeError('Lost response after server commit');
    return Response.json(closed);
  });
  await expect(closeBusinessDayMutationOptions(d).mutationFn!({ date: '2026-10-10' }, {} as never)).resolves.toEqual(
    closed,
  );
  expect(requests.map((request) => request.method)).toEqual(['POST', 'GET']);
  expect(requests[1]!.path).toBe('/api/finance/accommodations/hotel/business-days/2026-10-10');
});

it('rejects a result for another day instead of showing false closing success', async () => {
  const d = deps(async () => Response.json({ ...closed, businessDate: '2026-10-11' }));
  await expect(
    closeBusinessDayMutationOptions(d).mutationFn!({ date: '2026-10-10' }, {} as never),
  ).rejects.toBeDefined();
});

it('refreshes the original session checklist after conflict without changing its date optimistically', async () => {
  const d = deps(async () =>
    Response.json({ code: 'FINANCE_BUSINESS_DAY_BLOCKED', message: 'Resolve arrivals' }, { status: 409 }),
  );
  const key = businessDayKeys.current('session', 'hotel');
  const before = {
    businessDate: '2026-10-10',
    latestClosableDate: '2026-10-10',
    closableFrom: '2026-10-10T23:00:00Z',
    issues: [],
  };
  d.queryClient.setQueryData(key, before);
  const dateKey = cashBookKeys.businessDate('session', 'hotel');
  const summaryKey = cashBookKeys.currentSummary('session', 'hotel');
  const otherKey = cashBookKeys.businessDate('another-session', 'hotel');
  const shiftKey = cashShiftKeys.current('session', 'hotel');
  d.queryClient.setQueryData(dateKey, { businessDate: '2026-10-10' });
  d.queryClient.setQueryData(summaryKey, { businessDate: '2026-10-10', summary: {} });
  d.queryClient.setQueryData(otherKey, { businessDate: '2026-10-10' });
  d.queryClient.setQueryData(shiftKey, { mode: 'OFF', businessDate: '2026-10-10', shift: null });
  const mutation = d.queryClient.getMutationCache().build(d.queryClient, closeBusinessDayMutationOptions(d));
  await expect(mutation.execute({ date: '2026-10-10' })).rejects.toBeDefined();
  expect(d.queryClient.getQueryData(key)).toEqual(before);
  expect(d.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(d.queryClient.getQueryState(dateKey)?.isInvalidated).toBe(true);
  expect(d.queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(true);
  expect(d.queryClient.getQueryState(shiftKey)?.isInvalidated).toBe(true);
  expect(d.queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
  expect(d.queryClient.getQueryData(businessDayKeys.current('another-session', 'hotel'))).toBeUndefined();
});
