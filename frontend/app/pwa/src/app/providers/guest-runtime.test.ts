import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { sessionKeys } from '@repo/entities/session';
import { createGuestRuntime, STAY_RECHECK_MS } from './guest-runtime';

const devicePath = '/api/authentication/guest-device-session';
const baseUrl = 'https://guest.example';
const identity = {
  type: 'GUEST' as const,
  id: 'reservation',
  accommodationId: 'hotel',
  email: null,
  name: null,
  roleCodes: [],
  permissionCodes: [],
  accommodationName: 'Khách sạn Demo',
  roomCode: '304',
};
const otherIdentity = { ...identity, id: 'other-reservation', roomCode: '305' };
function credential(id = identity.id, exp = 4102444800) {
  return `e30.${btoa(JSON.stringify({ sub: id, subject_type: 'GUEST', exp })).replace(/=/g, '')}.c2ln`;
}
const token = credential();
const qr = `#access_token=${token}`;
const response = (value = identity) => Response.json(value);
const runtimes: ReturnType<typeof createGuestRuntime>[] = [];
function runtimeFor(fetcher: (url: string, init?: RequestInit) => Promise<Response>) {
  const runtime = createGuestRuntime({
    baseUrl,
    fetcher: (url, init) => fetcher(String(url), init),
    subscribeOnline: () => () => undefined,
  });
  runtimes.push(runtime);
  return runtime;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function flush() {
  for (let index = 0; index < 30; index++) await Promise.resolve();
}
function expectCookieRequest(init: RequestInit | undefined, stay?: string) {
  const headers = new Headers(init?.headers);
  expect(headers.get('Authorization')).toBeNull();
  expect(headers.get('X-StayFlow-Guest')).toBe('1');
  expect(headers.get('X-StayFlow-Guest-Stay')).toBe(stay ?? null);
  expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store' });
}
// The runtime reports process steps through the tab's storage and the browser's online event, which node lacks.
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
});
afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('guest runtime lifecycle', () => {
  it.each(['schema', 'body', '502', '503'] as const)(
    'reconciles a %s failure after the browser cookie changed instead of trusting the old identity',
    async (failure) => {
      let cookieIdentity = identity;
      let exchanges = 0;
      const calls: string[] = [];
      const runtime = runtimeFor(async (url, init) => {
        calls.push(init?.method ?? 'GET');
        if (init?.method === 'POST') {
          if (++exchanges === 1) return response();
          cookieIdentity = otherIdentity;
          if (failure === 'schema') return Response.json({ invalidIdentity: true });
          if (failure === '502' || failure === '503')
            return Response.json({ code: 'UNAVAILABLE' }, { status: Number(failure) });
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new TypeError('Lost response body'));
              },
            }),
            { headers: { 'Content-Type': 'application/json' } },
          );
        }
        expectCookieRequest(init);
        return response(cookieIdentity);
      });
      await runtime.adoptQr(qr);
      const previous = runtime.operations();
      await expect(runtime.adoptQr(`#access_token=${credential(otherIdentity.id)}`)).rejects.toMatchObject({
        name: 'GuestDeviceSessionUncertainError',
      });
      expect(runtime.getSessionScope()).toBeNull();
      expect(runtime.sessionStore.getState().restoreStatus).toBe('failed');
      expect(await previous.dependencies.client.request('/api/private', z.unknown())).toMatchObject({
        ok: false,
        error: { kind: 'aborted' },
      });
      expect(await runtime.restore()).toEqual(otherIdentity);
      expect(runtime.operations().identity).toEqual(otherIdentity);
      expect(calls).toEqual(['POST', 'POST', 'GET']);
    },
  );

  it('invalid newer QR input also supersedes an older pending restore', async () => {
    const pending = deferred<Response>();
    const runtime = runtimeFor(async () => pending.promise);
    const old = runtime.restore();
    await flush();
    await expect(runtime.adoptQr('invalid-qr')).rejects.toThrow('Invalid guest QR credential');
    pending.resolve(response());
    await expect(old).rejects.toMatchObject({ name: 'GuestDeviceAdoptionSupersededError' });
    expect(runtime.getSessionScope()).toBeNull();
  });
  it('exchanges only the QR bearer for an identity-only device session; operations use the captured stay', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response());
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(`${baseUrl}${devicePath}`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' });
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${token}`);
    expect(new Headers(init?.headers).get('X-StayFlow-Guest')).toBe('1');
    expect(runtime.sessionStore.getState().session).toEqual({ identity });
    await runtime.operations().dependencies.client.request('/api/task/test', z.unknown());
    expectCookieRequest(fetcher.mock.calls.at(-1)?.[1], identity.id);
  });

  it('keeps verified identity when an operation scope unmounts; rejects old scopes', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response());
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const first = runtime.operations();
    first.dispose();
    expect(runtime.queryClient.getQueryData(sessionKeys.identity(runtime.getSessionScope()!))).toEqual(identity);
    expect(await first.dependencies.client.request('/api/test', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'aborted' },
    });
    await runtime.operations().dependencies.client.request('/api/test', z.unknown());
    expectCookieRequest(fetcher.mock.calls.at(-1)?.[1], identity.id);
    expect(fetcher.mock.calls).toHaveLength(2);
  });

  it('does not return an old successful response after local reset and never revokes the cookie', async () => {
    const pendingResponse = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockImplementationOnce(() => pendingResponse.promise);
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const pending = runtime.operations().dependencies.client.request('/api/test', z.unknown());
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    runtime.reset();
    pendingResponse.resolve(Response.json({ private: true }));
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'aborted' } });
    await flush();
    expect(runtime.queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('restores a fresh runtime after F5 from the browser cookie without a bearer or local token', async () => {
    let cookieIdentity: typeof identity | null = null;
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'POST') {
        cookieIdentity = identity;
        return response();
      }
      expectCookieRequest(init);
      return cookieIdentity ? response(cookieIdentity) : new Response(null, { status: 401 });
    });
    const first = runtimeFor(fetcher);
    await first.adoptQr(qr);
    await first.dispose();
    expect(cookieIdentity).toEqual(identity);
    const second = runtimeFor(fetcher);
    await expect(second.restore()).resolves.toEqual(identity);
    expect(second.sessionStore.getState().session).toEqual({ identity });
    expect(second.operations().identity).toEqual(identity);
    expect(fetcher.mock.calls).toHaveLength(2);
    expect(fetcher.mock.calls.at(-1)?.[0]).toBe(`${baseUrl}${devicePath}`);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('treats restore without a cookie as signed out, without invoking logout', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
    const runtime = runtimeFor(fetcher);
    await expect(runtime.restore()).resolves.toBeNull();
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.sessionStore.getState().restoreStatus).toBe('ready');
    expect(runtime.takeStayEnded()).toBe(false);
    expectCookieRequest(fetcher.mock.calls[0]?.[1]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('preserves verified UI and cache when restore fails, then recovers on retry', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(response());
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.getSessionScope();
    runtime.queryClient.setQueryData(['guest-test', scope], { private: true });
    await expect(runtime.restore()).rejects.toThrow();
    expect(runtime.getSessionScope()).toBe(scope);
    expect(runtime.sessionStore.getState()).toMatchObject({ session: { identity }, restoreStatus: 'failed' });
    expect(runtime.queryClient.getQueryData(['guest-test', scope])).toEqual({ private: true });
    await expect(runtime.restore()).resolves.toEqual(identity);
    expect(runtime.getSessionScope()).toBe(scope);
    expect(runtime.sessionStore.getState().restoreStatus).toBe('ready');
  });

  it('awaits explicit logout, preserves state/cache on failure, and retries DELETE', async () => {
    const logout = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockImplementationOnce(() => logout.promise)
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.getSessionScope();
    runtime.queryClient.setQueryData(['guest-test', scope], { private: true });
    const pending = runtime.leave();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(runtime.getSessionScope()).toBe(scope);
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe('DELETE');
    expectCookieRequest(fetcher.mock.calls[1]?.[1]);
    logout.resolve(Response.json({ code: 'INTERNAL_ERROR' }, { status: 500 }));
    await expect(pending).rejects.toThrow();
    expect(runtime.getSessionScope()).toBe(scope);
    expect(runtime.queryClient.getQueryData(['guest-test', scope])).toEqual({ private: true });
    await runtime.leave();
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(fetcher.mock.calls[2]?.[1]?.method).toBe('DELETE');
  });

  it('local reset, operation unmount and runtime disposal never DELETE or revoke', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response());
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    runtime.operations().dispose();
    runtime.reset();
    await runtime.dispose();
    expect(fetcher.mock.calls).toHaveLength(1);
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('orders actual cookie writes across StrictMode disposal and a new runtime, then restores the latest stay', async () => {
    const oldExchange = deferred<Response>();
    let cookieIdentity: typeof identity | null = null;
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === 'POST') {
        const bearer = new Headers(init.headers).get('Authorization');
        if (bearer === `Bearer ${token}`) {
          const result = await oldExchange.promise;
          cookieIdentity = identity;
          return result;
        }
        cookieIdentity = otherIdentity;
        return response(otherIdentity);
      }
      return cookieIdentity ? response(cookieIdentity) : new Response(null, { status: 401 });
    });
    const first = runtimeFor(fetcher);
    const abandoned = first.adoptQr(qr).catch((cause) => cause);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const oldSignal = fetcher.mock.calls[0]?.[1]?.signal;
    await first.dispose();
    expect(oldSignal?.aborted).toBe(false);
    const second = runtimeFor(fetcher);
    const adopted = second.adoptQr(`#access_token=${credential(otherIdentity.id)}`);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    oldExchange.resolve(response());
    expect(await abandoned).toBeInstanceOf(Error);
    await expect(adopted).resolves.toEqual(otherIdentity);
    expect(cookieIdentity).toEqual(otherIdentity);
    await second.dispose();
    const fresh = runtimeFor(fetcher);
    await expect(fresh.restore()).resolves.toEqual(otherIdentity);
    expect(fresh.sessionStore.getState().session).toEqual({ identity: otherIdentity });
    expectCookieRequest(fetcher.mock.calls.at(-1)?.[1]);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('an explicit new QR supersedes a pending restore and its old body cannot become the UI session', async () => {
    const oldRestore = deferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => oldRestore.promise)
      .mockResolvedValueOnce(response(otherIdentity));
    const runtime = runtimeFor(fetcher);
    const restoring = runtime.restore().catch((cause) => cause);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const adopting = runtime.adoptQr(`#access_token=${credential(otherIdentity.id)}`);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    oldRestore.resolve(response());
    expect(await restoring).toBeInstanceOf(Error);
    await expect(adopting).resolves.toEqual(otherIdentity);
    expect(runtime.sessionStore.getState().session).toEqual({ identity: otherIdentity });
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe('POST');
  });

  it('preserves a valid guest after resource 403 but clears locally on revoked restore', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(new Response('{}', { status: 403 }))
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(new Response('{}', { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    expect(await scope.dependencies.client.request('/api/test', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 403 },
    });
    expect(runtime.getSessionScope()).not.toBeNull();
    await scope.dependencies.client.request('/api/test', z.unknown());
    expect(runtime.getSessionScope()).toBeNull();
    expect(fetcher.mock.calls[2]?.[0]).toBe(`${baseUrl}${devicePath}`);
    expectCookieRequest(fetcher.mock.calls[2]?.[1]);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('a different cookie stay after resource 403 only resets local UI and never logs out another tab', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(new Response('{}', { status: 403 }))
      .mockResolvedValueOnce(response(otherIdentity));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    const result = await scope.dependencies.client.request('/api/test', z.unknown());
    expect(result).toMatchObject({ ok: false, error: { kind: 'aborted' } });
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.sessionStore.getState().session).toBeNull();
    expectCookieRequest(fetcher.mock.calls[1]?.[1], identity.id);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('keeps the guest on an unknown route or a server fault; only 401 ends the session', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND' }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ code: 'INTERNAL_ERROR' }, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ code: 'GUEST_UNAUTHENTICATED' }, { status: 401 }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    expect(await scope.dependencies.client.request('/api/missing', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 404, code: 'NOT_FOUND' },
    });
    expect(await scope.dependencies.client.request('/api/fault', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 500, code: 'INTERNAL_ERROR' },
    });
    expect(runtime.getSessionScope()).not.toBeNull();
    await scope.dependencies.client.request('/api/test', z.unknown());
    expect(runtime.getSessionScope()).toBeNull();
  });

  it('tells an ended stay apart from a revoked session', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(Response.json({ code: 'AUTHENTICATION_STAY_ENDED' }, { status: 401 }))
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(Response.json({ code: 'AUTHENTICATION_FAILED' }, { status: 401 }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    await runtime.operations().dependencies.client.request('/api/test', z.unknown());
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.takeStayEnded()).toBe(true);
    expect(runtime.takeStayEnded()).toBe(false);
    await runtime.adoptQr(qr);
    await runtime.operations().dependencies.client.request('/api/test', z.unknown());
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.takeStayEnded()).toBe(false);
  });

  it('polls server cookie state every five minutes, ignores QR expiry and preserves network failures', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(response())
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(Response.json({ code: 'AUTHENTICATION_STAY_ENDED' }, { status: 401 }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(`#access_token=${credential(identity.id, Math.floor(Date.now() / 1000) + 5)}`);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(STAY_RECHECK_MS - 5000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(runtime.getSessionScope()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(STAY_RECHECK_MS);
    expect(runtime.getSessionScope()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(STAY_RECHECK_MS);
    expect(runtime.getSessionScope()).toBeNull();
    expect(runtime.takeStayEnded()).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(4);
    for (const [url, init] of fetcher.mock.calls.slice(1)) {
      expect(url).toBe(`${baseUrl}${devicePath}`);
      expectCookieRequest(init);
    }
  });

  it('rejects a response body that finishes decoding after scope disposal', async () => {
    const body = deferred<unknown>();
    const delayedResponse = new Response('{}');
    vi.spyOn(delayedResponse, 'json').mockImplementation(() => body.promise);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response()).mockResolvedValueOnce(delayedResponse);
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    const pending = scope.dependencies.client.request('/api/test', z.unknown());
    await vi.waitFor(() => expect(delayedResponse.json).toHaveBeenCalledOnce());
    scope.dispose();
    body.resolve({ private: true });
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'aborted' } });
  });

  it('bounds a stalled device response body to ten seconds without disposal aborting its cookie write', async () => {
    vi.useFakeTimers();
    let failBody!: (error: unknown) => void;
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      if (fetcher.mock.calls.length > 1) return response();
      return new Response(
        new ReadableStream({
          start(controller) {
            failBody = (error) => controller.error(error);
            init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason), { once: true });
          },
        }),
      );
    });
    const first = runtimeFor(fetcher);
    let settled = false;
    const pending = first
      .adoptQr(qr)
      .catch((cause) => cause)
      .finally(() => {
        settled = true;
      });
    await flush();
    await first.dispose();
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
    const second = runtimeFor(fetcher);
    const restoring = second.restore();
    await vi.advanceTimersByTimeAsync(9999);
    expect(settled).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    const timedOut = settled;
    // Release the fake body even if the deadline regresses, so this failure cannot poison the shared queue.
    if (!settled) failBody(new DOMException('Fixture cleanup', 'AbortError'));
    expect(await pending).toBeInstanceOf(Error);
    await expect(restoring).resolves.toEqual(identity);
    expect(timedOut).toBe(true);
    expectCookieRequest(fetcher.mock.calls[1]?.[1]);
  });

  it('opens SSE with the captured cookie stay and cancels its reader when the scope unmounts', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(new Response(stream, { headers: { 'content-type': 'text/event-stream' } }));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    const stop = scope.subscribeChannel('channel');
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      `${baseUrl}/api/communication/accommodations/hotel/channels/channel/stream`,
    );
    expectCookieRequest(fetcher.mock.calls[1]?.[1], identity.id);
    expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).get('Accept')).toBe('text/event-stream');
    await flush();
    scope.dispose();
    stop();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
    expect(fetcher.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
    expect(runtime.sessionStore.getState().session).toEqual({ identity });
    expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('fetches preview with the captured cookie stay and revokes its URL once on scope disposal', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:guest-preview');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(new Response(new Blob(['image'], { type: 'image/png' })));
    const runtime = runtimeFor(fetcher);
    await runtime.adoptQr(qr);
    const scope = runtime.operations();
    const preview = await scope.loadMessageAttachment('channel', 'message', 'attachment');
    expect(preview.url).toBe('blob:guest-preview');
    expectCookieRequest(fetcher.mock.calls.at(-1)?.[1], identity.id);
    expect(fetcher.mock.calls.at(-1)?.[0]).toBe(
      `${baseUrl}/api/communication/accommodations/hotel/channels/channel/messages/message/attachments/attachment`,
    );
    scope.dispose();
    preview.dispose();
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:guest-preview');
  });
});
