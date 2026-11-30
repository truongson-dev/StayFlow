import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAppRuntime } from './runtime';
import { createCommunicationRuntime } from './communication-runtime';
import { createScopedOperations } from './scoped-operations';
import { sessionKeys } from '@repo/entities/session';

const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};
const config = { apiBaseUrl: 'https://api.test' };
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const media = () => ({
  connect: vi.fn(async () => undefined),
  disconnect: vi.fn(async () => undefined),
  setTransmitting: vi.fn(async () => undefined),
});
const multipart = { build: async () => new FormData() };
const steps = {
  storage: { get: async () => null, set: async () => undefined, remove: async () => undefined },
  subscribeOnline: () => () => undefined,
};

describe('headless app resource coordination', () => {
  it('stops live resources before a self email update and clears revoked credentials after success', async () => {
    const events: string[] = [];
    const runtime = createAppRuntime(config, {
      fetcher: async (_url, init) => {
        events.push(`update:${new Headers(init?.headers).get('Authorization')}`);
        return Response.json({
          id: 'self',
          accommodationId: 'hotel',
          name: 'Staff',
          email: 'new@example.test',
          phone: null,
          active: true,
          createdAt: '2026-09-10T00:00:00Z',
          updatedAt: '2026-09-10T00:00:00Z',
        });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const scope = runtime.getSessionScope()!;
    runtime.queryClient.setQueryData(sessionKeys.identity(scope), {
      id: 'self',
      type: 'STAFF',
      email: 'old@example.test',
    });
    const operations = createScopedOperations(runtime, 'hotel', multipart, steps);
    runtime.resources.register({
      kind: 'voice',
      stop: () => {
        events.push('voice');
      },
    });
    await operations.updateStaffProfile({ staffId: 'self', name: 'Staff', email: 'new@example.test', phone: null });
    expect(events).toEqual(['voice', 'update:Bearer access-one']);
    expect(runtime.sessionStore.getState().session).toBeNull();
    expect(runtime.queryClient.getQueryData(sessionKeys.identity(scope))).toBeUndefined();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('cleans in order with the old bearer and blocks new resources/commands during logout', async () => {
    const events: string[] = [];
    const pending = deferred();
    const runtime = createAppRuntime(config, {
      fetcher: async (_url, init) => {
        events.push(`logout:${new Headers(init?.headers).get('Authorization')}`);
        return new Response(null, { status: 204 });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart, steps);
    runtime.resources.register({
      kind: 'push',
      stop: () => {
        events.push('push');
      },
    });
    runtime.resources.register({
      kind: 'voice',
      stop: async () => {
        events.push('voice');
        await pending.promise;
      },
    });
    runtime.resources.register({
      kind: 'stream',
      stop: () => {
        events.push('stream');
      },
    });
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch: fetch,
    });
    const logout = runtime.signOut.signOut();
    await vi.waitFor(() => expect(events).toEqual(['stream', 'voice']));
    expect(() => communication.channel('hotel', 'channel')).toThrow('transition');
    expect(() => createScopedOperations(runtime, 'hotel', multipart, steps)).toThrow('transition');
    expect(await operations.dependencies.client.request('/must-not-send', z.unknown())).toMatchObject({ ok: false });
    pending.resolve();
    await logout;
    expect(events).toEqual(['stream', 'voice', 'push', 'logout:Bearer access-one']);
    expect(runtime.sessionStore.getState().session).toBeNull();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('invalidates detached channel handles and stale operation clients after scope changes', async () => {
    const fetcher = vi.fn(async () => new Response());
    const runtime = createAppRuntime(config, { fetcher });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart, steps);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch: fetch,
    });
    const channel = communication.channel('hotel', 'channel');
    await runtime.resources.cleanup();
    expect(() => channel.voice.join()).toThrow('changed');
    expect(() => channel.startStream()).toThrow('changed');
    runtime.sessionStore.getState().establish({ ...tokens, accessToken: 'another-actor' });
    expect(await operations.dependencies.client.request('/must-not-send', z.unknown())).toMatchObject({ ok: false });
    expect(fetcher).not.toHaveBeenCalled();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('reconnects actual authenticated SSE transport with the rotated bearer', async () => {
    const headers: (string | null)[] = [];
    const streamFetch: typeof fetch = async (_url, init) => {
      headers.push(new Headers(init?.headers).get('Authorization'));
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    };
    const runtime = createAppRuntime(config, {
      fetcher: async () => Response.json({ ...tokens, accessToken: 'access-two' }),
    });
    runtime.sessionStore.getState().establish(tokens);
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, { createMedia: media, streamFetch });
    const channel = communication.channel('hotel', 'channel');
    channel.startStream();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one']));
    await runtime.refreshSession.refresh();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one', 'Bearer access-two']));
    await channel.dispose();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    expect(runtime.errors).toEqual([]);
  });
  it.each(['before refresh', 'during refresh'] as const)(
    'keeps an explicitly stopped stream closed when stopped %s',
    async (when) => {
      const pending = deferred();
      const fetcher = vi.fn(async () => {
        await pending.promise;
        return Response.json({ ...tokens, accessToken: 'access-two' });
      });
      const headers: (string | null)[] = [];
      const streamFetch: typeof fetch = async (_url, init) => {
        headers.push(new Headers(init?.headers).get('Authorization'));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(': connected\n\n'));
              init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      };
      const runtime = createAppRuntime(config, { fetcher });
      runtime.sessionStore.getState().establish(tokens);
      const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, { createMedia: media, streamFetch });
      const channel = communication.channel('hotel', 'channel');
      try {
        channel.startStream();
        await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one']));
        if (when === 'before refresh') channel.stopStream();
        const refresh = runtime.refreshSession.refresh();
        await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
        if (when === 'during refresh') channel.stopStream();
        pending.resolve();
        await refresh;
        expect(headers).toEqual(['Bearer access-one']);
        channel.startStream();
        await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one', 'Bearer access-two']));
        expect(runtime.errors).toEqual([]);
      } finally {
        pending.resolve();
        await channel.dispose();
        runtime.signIn.dispose();
        runtime.recovery.dispose();
      }
    },
  );
  it('cancels policy writes on cleanup and blocks the old session', async () => {
    let finish: ((response: Response) => void) | undefined;
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const runtime = createAppRuntime(config, { fetcher: (url, init) => fetcher(String(url), init) });
    runtime.sessionStore.getState().establish(tokens);
    const operations = createScopedOperations(runtime, 'hotel', multipart, steps);
    const policy = operations.configureBusinessPolicy();
    const removePolicy = () =>
      runtime.queryClient
        .getMutationCache()
        .build(runtime.queryClient, policy.deleteMutationOptions)
        .execute(undefined);
    const pending = removePolicy();
    const rejected = expect(pending).rejects.toThrow();
    await vi.waitFor(() => expect(finish).toBeDefined());
    await runtime.resources.cleanup();
    finish?.(
      Response.json({
        id: null,
        stored: false,
        source: 'DEFAULT',
        enabled: null,
        key: 'task.sla',
        value: { reminderMinutes: 5, escalationMinutes: 10 },
        accommodationId: 'hotel',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }),
    );
    await rejected;
    runtime.sessionStore.getState().clear();
    await expect(removePolicy()).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });

  it('pauses heartbeat and push rotation through a slow refresh then sends the fresh bearer', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2028-01-01T00:00:00Z'));
    let resolveRefresh!: (response: Response) => void;
    const pendingRefresh = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    let rotateToken: ((token: string) => void) | undefined;
    const requests: { path: string; authorization: string | null }[] = [];
    const session = () => ({
      id: 'voice-id',
      channelId: 'channel',
      staffId: 'staff',
      joinedAt: '2028-01-01T00:00:00Z',
      leftAt: null,
      lastSeenAt: new Date().toISOString(),
    });
    const runtime = createAppRuntime(config, {
      fetcher: async (url, init) => {
        const path = new URL(String(url)).pathname;
        requests.push({ path, authorization: new Headers(init?.headers).get('Authorization') });
        if (path.endsWith('/refresh')) return pendingRefresh;
        if (path.endsWith('/voice/sessions'))
          return Response.json({
            session: session(),
            serverUrl: 'wss://voice.test',
            roomName: 'room',
            participantIdentity: 'staff',
            accessToken: 'media',
            tokenExpiresAt: '2030-01-01T00:00:00Z',
            heartbeatIntervalSeconds: 1,
            leaseSeconds: 60,
          });
        if (path.endsWith('/heartbeat') || path.endsWith('/leave')) return Response.json(session());
        if (path.endsWith('/revoke')) return new Response(null, { status: 200 });
        return Response.json({ id: 'push-id', deviceId: 'device', active: true });
      },
    });
    runtime.sessionStore.getState().establish(tokens);
    const streamRequests = vi.fn();
    const streamFetch: typeof fetch = async () => {
      streamRequests();
      throw new Error('An unopened SSE stream must not connect during refresh');
    };
    const communication = createCommunicationRuntime(runtime, config.apiBaseUrl, {
      createMedia: media,
      streamFetch,
      push: {
        createDeviceId: () => 'device',
        storage: { get: async () => 'device', set: async () => undefined, remove: async () => undefined },
        tokens: {
          getToken: async () => 'native-fcm-initial-123456789',
          subscribe: (listener) => {
            rotateToken = listener;
            return () => {
              rotateToken = undefined;
            };
          },
        },
      },
    });
    const channel = communication.channel('hotel', 'channel');
    const push = communication.push('hotel');
    try {
      await channel.voice.join();
      await push.register();
      const beforeRefresh = requests.length;
      const refresh = runtime.refreshSession.refresh();
      await Promise.resolve();
      rotateToken?.('native-fcm-rotated-123456789');
      await vi.advanceTimersByTimeAsync(5000);
      expect(requests.slice(beforeRefresh).map((request) => request.path)).toEqual(['/api/authentication/refresh']);
      expect(channel.voice.store.getState().phase).toBe('connected');
      resolveRefresh(Response.json({ ...tokens, accessToken: 'rotated-access' }));
      await refresh;
      await vi.advanceTimersByTimeAsync(0);
      const background = requests.slice(beforeRefresh + 1);
      expect(background.some((request) => request.path.endsWith('/heartbeat'))).toBe(true);
      expect(background.some((request) => request.path.includes('/push/devices/'))).toBe(true);
      expect(background.every((request) => request.authorization === 'Bearer rotated-access')).toBe(true);
      expect(streamRequests).not.toHaveBeenCalled();
      expect(runtime.errors).toEqual([]);
      await channel.dispose();
      await push.revoke();
    } finally {
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      vi.useRealTimers();
    }
  });
});
