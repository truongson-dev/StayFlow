import { describe, expect, it, vi } from 'vitest';
import { sessionKeys } from '@repo/entities/session';
import { createAppRuntime } from './runtime';
import { createCheckinHandoffRuntime } from './checkin-handoff-runtime';

const tokens = {
  serverTime: '2026-09-28T10:00:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};
const config = { apiBaseUrl: 'https://api.test' };
const handoff = {
  id: 'scan-one',
  accommodationId: 'hotel',
  groupId: 'group-one',
  code: 'AB12CD',
  createdAt: '2026-09-28T10:00:00Z',
};

describe('extension check-in handoff lifecycle', () => {
  it('rotates credentials without replaying scans, then isolates a new account from the old stream', async () => {
    const headers: (string | null)[] = [];
    const signals: AbortSignal[] = [];
    const writers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const streamFetch: typeof fetch = async (_url, init) => {
      headers.push(new Headers(init?.headers).get('Authorization'));
      signals.push(init!.signal!);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            writers.push(controller);
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    };
    const runtime = createAppRuntime(config, {
      fetcher: async (url) =>
        String(url).endsWith('/refresh')
          ? Response.json({ ...tokens, accessToken: 'access-two' })
          : new Response(null, { status: 204 }),
    });
    const receive = vi.fn();
    const nextReceive = vi.fn();
    const emit = (index: number, id: string) =>
      writers[index]!.enqueue(
        new TextEncoder().encode(`event: checkin-group\ndata: ${JSON.stringify({ ...handoff, id })}\n\n`),
      );
    runtime.sessionStore.getState().establish(tokens);
    runtime.queryClient.setQueryData(sessionKeys.identity(runtime.getSessionScope()!), { id: 'staff', type: 'STAFF' });
    const open = createCheckinHandoffRuntime(runtime, config.apiBaseUrl, streamFetch);
    const stream = open('hotel', 'staff', receive);
    let next: ReturnType<typeof open> | undefined;
    try {
      stream.start();
      await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one']));
      emit(0, 'scan-one');
      await vi.waitFor(() => expect(receive).toHaveBeenCalledOnce());
      await runtime.refreshSession.refresh();
      await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one', 'Bearer access-two']));
      expect(signals[0]?.aborted).toBe(true);
      emit(1, 'scan-one');
      emit(1, 'scan-two');
      await vi.waitFor(() => expect(receive).toHaveBeenCalledTimes(2));
      expect(receive.mock.calls.map(([value]) => value.id)).toEqual(['scan-one', 'scan-two']);

      await runtime.signOut.signOut();
      expect(signals[1]?.aborted).toBe(true);
      runtime.sessionStore.getState().establish({ ...tokens, accessToken: 'other-account' });
      runtime.queryClient.setQueryData(sessionKeys.identity(runtime.getSessionScope()!), {
        id: 'other-staff',
        type: 'STAFF',
      });
      expect(() => stream.start()).toThrow('changed');
      expect(() => open('hotel', 'staff', receive)).toThrow('Staff identity');
      next = open('hotel', 'other-staff', nextReceive);
      next.start();
      await vi.waitFor(() => expect(headers.at(-1)).toBe('Bearer other-account'));
      emit(2, 'scan-one');
      await vi.waitFor(() => expect(nextReceive).toHaveBeenCalledExactlyOnceWith(handoff));
      expect(receive).toHaveBeenCalledTimes(2);
    } finally {
      stream.dispose();
      next?.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.queryClient.clear();
    }
  });
});
