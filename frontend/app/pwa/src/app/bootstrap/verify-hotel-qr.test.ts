import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { HOTEL_QR_CHECK_TIMEOUT_MS, verifyHotelQr } from './verify-hotel-qr';

const data = {
  accommodationName: 'Test Hotel',
  today: '2026-10-13',
  maxCheckInDate: '2026-10-14',
  asksGroupPayment: true,
  roomTypes: [],
};
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const clientWith = (fetcher: typeof fetch | ReturnType<typeof vi.fn<typeof fetch>>) =>
  createHttpClient({
    baseUrl: 'https://guest.example.test',
    fetcher: fetcher as typeof fetch,
    getHeaders: () => ({ Authorization: 'Bearer test-only' }),
  });
it('validates the existing public hotel options schema without forwarding credentials or caching', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(data)));
  await verifyHotelQr(clientWith(fetcher), 'hotel-a', new AbortController().signal);
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toBe('https://guest.example.test/api/guest/public/accommodations/hotel-a/checkin-groups/options');
  expect(new Headers(init?.headers).has('authorization')).toBe(false);
  expect(init?.cache).toBe('no-store');
  expect(vi.getTimerCount()).toBe(0);
});
it('returns a distinct missing-hotel failure without retries', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 404 }));
  await expect(verifyHotelQr(clientWith(fetcher), 'missing', new AbortController().signal)).rejects.toMatchObject({
    reason: 'not-found',
  });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it.each([
  ['offline', () => Promise.reject(new TypeError('Offline'))],
  ['wrong response schema', () => Promise.resolve(new Response('{}'))],
  ['server failure', () => Promise.resolve(new Response('{}', { status: 503 }))],
] as const)('keeps %s recoverable instead of navigating to an unverified hotel', async (_, request) => {
  await expect(
    verifyHotelQr(clientWith(request as typeof fetch), 'hotel', new AbortController().signal),
  ).rejects.toMatchObject({ reason: 'unavailable' });
  expect(vi.getTimerCount()).toBe(0);
});
it.each(['fetch', 'response body'] as const)('bounds a never-resolving %s and aborts the request', async (stage) => {
  let signal: AbortSignal | null | undefined;
  const fetcher: typeof fetch = async (_, init) => {
    signal = init?.signal;
    if (stage === 'fetch') return new Promise<Response>(() => undefined);
    return { ok: true, status: 200, json: () => new Promise(() => undefined) } as unknown as Response;
  };
  const pending = verifyHotelQr(clientWith(fetcher), 'hotel', new AbortController().signal);
  const outcome = expect(pending).rejects.toMatchObject({ reason: 'timeout' });
  await vi.advanceTimersByTimeAsync(HOTEL_QR_CHECK_TIMEOUT_MS);
  await outcome;
  expect(signal?.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
it('cancels an in-flight validation on replacement or unmount and removes the deadline', async () => {
  const parent = new AbortController();
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Promise<Response>(() => undefined));
  const pending = verifyHotelQr(clientWith(fetcher), 'hotel', parent.signal);
  const outcome = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(1);
  expect(fetcher).toHaveBeenCalledOnce();
  parent.abort();
  await outcome;
  expect(fetcher.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
it('does not start a request for an already cancelled screen', async () => {
  const parent = new AbortController();
  parent.abort();
  const fetcher = vi.fn<typeof fetch>();
  await expect(verifyHotelQr(clientWith(fetcher), 'hotel', parent.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(fetcher).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
