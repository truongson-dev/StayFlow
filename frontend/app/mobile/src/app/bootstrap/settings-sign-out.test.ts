import { afterEach, expect, it, vi } from 'vitest';
import { createAppRuntime } from '../providers/runtime';
import { createScopedOperations } from '../providers/scoped-operations';
import { signOutFromSettings } from './settings-sign-out';

const runtimes: ReturnType<typeof createAppRuntime>[] = [];
afterEach(() => {
  for (const runtime of runtimes.splice(0)) {
    runtime.queryClient.clear();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  }
});
function setup(stop: () => Promise<Response>, logout = async () => new Response(null, { status: 204 })) {
  const requests: string[] = [];
  const runtime = createAppRuntime(
    { apiBaseUrl: 'https://api.test' },
    {
      fetcher: async (url) => {
        const path = new URL(String(url)).pathname;
        requests.push(path);
        return path.endsWith('/stop') ? stop() : logout();
      },
    },
  );
  runtimes.push(runtime);
  runtime.sessionStore.getState().establish({
    status: 'AUTHENTICATED',
    accessToken: 'test-access',
    refreshToken: 'test-refresh',
    expiresAt: '2030-01-01T00:00:00Z',
    serverTime: '2029-12-31T23:45:00Z',
    tokenType: 'Bearer',
  });
  const operations = createScopedOperations(runtime, 'hotel', { build: async () => new FormData() });
  return { runtime, operations, requests };
}
const stopped = () =>
  Response.json({
    id: 'shift',
    staffId: 'staff',
    accommodationId: 'hotel',
    startedAt: '2026-10-30T00:00:00Z',
    expectedEndAt: '2026-10-30T08:00:00Z',
    endedAt: '2026-10-30T04:00:00Z',
  });
const stopPath = '/api/staff/accommodations/hotel/work-shifts/current/stop';
const signOutPath = '/api/authentication/sign-out';

it('waits for stop before sign-out and releases both runtime transitions', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const { runtime, operations, requests } = setup(() => pending);
  const revokePush = vi.fn();
  runtime.resources.register({ kind: 'push', stop: revokePush });
  const result = signOutFromSettings(runtime.signOut.signOut, operations.stopWorkShift);
  await vi.waitFor(() => expect(requests).toEqual([stopPath]));
  expect(runtime.getTransition()).toBe('stop-work-shift');
  expect(runtime.sessionStore.getState().session).not.toBeNull();
  expect(revokePush).not.toHaveBeenCalled();
  finish(stopped());
  await result;
  expect(requests).toEqual([stopPath, signOutPath]);
  expect(runtime.getTransition()).toBeNull();
  expect(runtime.sessionStore.getState().session).toBeNull();
  expect(revokePush).toHaveBeenCalledOnce();
});

it.each(['network', 'server', 'permission', 'other-not-found'])(
  'keeps login on %s stop failure and permits manual retry',
  async (failure) => {
    const stop = vi.fn(async () => {
      if (failure === 'network') throw new TypeError('Network request failed');
      return Response.json(
        { code: failure === 'permission' ? 'STAFF_FORBIDDEN' : 'OTHER_ERROR' },
        {
          status: failure === 'permission' ? 403 : failure === 'other-not-found' ? 404 : 500,
        },
      );
    });
    const { runtime, operations, requests } = setup(stop);
    await expect(signOutFromSettings(runtime.signOut.signOut, operations.stopWorkShift)).rejects.toBeDefined();
    expect(requests).toEqual([stopPath]);
    expect(runtime.getTransition()).toBeNull();
    expect(runtime.sessionStore.getState().session).not.toBeNull();
    stop.mockImplementation(async () => stopped());
    await signOutFromSettings(runtime.signOut.signOut, operations.stopWorkShift);
    expect(requests).toEqual([stopPath, stopPath, signOutPath]);
  },
);

it('continues when the backend reports STAFF_NOT_FOUND', async () => {
  const { runtime, operations, requests } = setup(async () =>
    Response.json({ code: 'STAFF_NOT_FOUND' }, { status: 404 }),
  );
  await signOutFromSettings(runtime.signOut.signOut, operations.stopWorkShift);
  expect(requests).toEqual([stopPath, signOutPath]);
  expect(runtime.sessionStore.getState().session).toBeNull();
});

it('only signs out when no shift is open', async () => {
  const stop = vi.fn(async () => stopped());
  const { runtime, requests } = setup(stop);
  await signOutFromSettings(runtime.signOut.signOut);
  expect(stop).not.toHaveBeenCalled();
  expect(requests).toEqual([signOutPath]);
});

it('preserves local sign-out when the sign-out API fails after closing duty', async () => {
  const { runtime, operations, requests } = setup(
    async () => stopped(),
    async () => Response.json({ code: 'UNAVAILABLE' }, { status: 503 }),
  );
  await expect(signOutFromSettings(runtime.signOut.signOut, operations.stopWorkShift)).rejects.toBeDefined();
  expect(requests).toEqual([stopPath, signOutPath]);
  expect(runtime.sessionStore.getState().session).toBeNull();
  expect(runtime.getTransition()).toBeNull();
});
