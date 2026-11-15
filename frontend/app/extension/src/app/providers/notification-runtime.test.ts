import { describe, expect, it, vi } from 'vitest';
import { staffKeys } from '@repo/entities/staff';
import { accessKeys } from '@repo/entities/access';
import { sessionKeys } from '@repo/entities/session';
import { taskKeys } from '@repo/entities/task';
import { createAppRuntime } from './runtime';
import { createNotificationRuntime } from './notification-runtime';
const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};
const config = { apiBaseUrl: 'https://api.test' };
describe('extension notification lifecycle', () => {
  it('reconnects with refreshed credentials and stops on logout with no stale restart', async () => {
    const headers: (string | null)[] = [];
    const signals: AbortSignal[] = [];
    const streamFetch: typeof fetch = async (_url, init) => {
      headers.push(new Headers(init?.headers).get('Authorization'));
      signals.push(init!.signal!);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('event: resync\ndata: {"staffId":"staff"}\n\n'));
            init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    };
    const runtime = createAppRuntime(config, {
      fetcher: async (url) =>
        String(url).includes('refresh')
          ? Response.json({ ...tokens, accessToken: 'access-two' })
          : new Response(null, { status: 204 }),
    });
    runtime.sessionStore.getState().establish(tokens);
    runtime.queryClient.setQueryData(sessionKeys.identity(runtime.getSessionScope()!), { id: 'staff', type: 'STAFF' });
    const taskListKey = taskKeys.lists(runtime.getSessionScope()!, 'hotel');
    const taskDetailKey = taskKeys.detail(runtime.getSessionScope()!, 'hotel', 'task');
    const taskAttachmentsKey = taskKeys.attachments(runtime.getSessionScope()!, 'hotel', 'task');
    runtime.queryClient.setQueryData(taskListKey, []);
    runtime.queryClient.setQueryData(taskDetailKey, { id: 'task', status: 'force_assigned' });
    runtime.queryClient.setQueryData(taskAttachmentsKey, []);
    const stream = createNotificationRuntime(runtime, config.apiBaseUrl, streamFetch)('hotel', 'staff');
    stream.start();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one']));
    await vi.waitFor(() => {
      expect(runtime.queryClient.getQueryState(taskListKey)?.isInvalidated).toBe(true);
      expect(runtime.queryClient.getQueryState(taskDetailKey)?.isInvalidated).toBe(true);
      expect(runtime.queryClient.getQueryState(taskAttachmentsKey)?.isInvalidated).toBe(true);
    });
    await runtime.refreshSession.refresh();
    await vi.waitFor(() => expect(headers).toEqual(['Bearer access-one', 'Bearer access-two']));
    expect(signals[0]?.aborted).toBe(true);
    await runtime.signOut.signOut();
    expect(signals[1]?.aborted).toBe(true);
    expect(() => stream.start()).toThrow('changed');
    stream.dispose();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });
  it.each(['WORK_SHIFT_REQUIRED', 'NOTIFICATION_FORBIDDEN'])(
    'refreshes duty only for a shift refusal (%s)',
    async (code) => {
      const runtime = createAppRuntime(config);
      runtime.sessionStore.getState().establish(tokens);
      const scope = runtime.getSessionScope()!;
      runtime.queryClient.setQueryData(sessionKeys.identity(scope), { id: 'staff', type: 'STAFF' });
      const dutyKey = staffKeys.myShift(scope, 'hotel');
      runtime.queryClient.setQueryData(dutyKey, { shift: null });
      const report = vi.spyOn(runtime, 'reportError').mockImplementation(() => {});
      const fetcher = vi.fn(async () => Response.json({ code, message: 'Denied' }, { status: 403 }));
      const stream = createNotificationRuntime(runtime, config.apiBaseUrl, fetcher)('hotel', 'staff');
      stream.start();
      await vi.waitFor(() => {
        if (code === 'WORK_SHIFT_REQUIRED')
          expect(runtime.queryClient.getQueryState(dutyKey)?.isInvalidated).toBe(true);
        else expect(report).toHaveBeenCalledOnce();
      });
      if (code === 'WORK_SHIFT_REQUIRED') expect(report).not.toHaveBeenCalled();
      else expect(runtime.queryClient.getQueryState(dutyKey)?.isInvalidated).toBe(false);
      expect(fetcher).toHaveBeenCalledOnce();
      stream.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
    },
  );
  it.each(['SUBSCRIPTION_REQUIRED', 'SUBSCRIPTION_EXPIRED'])(
    'answers a plan refusal (%s) by asking for access again, not by reporting an error',
    async (code) => {
      const runtime = createAppRuntime(config);
      runtime.sessionStore.getState().establish(tokens);
      const scope = runtime.getSessionScope()!;
      runtime.queryClient.setQueryData(sessionKeys.identity(scope), { id: 'staff', type: 'STAFF' });
      const accessKey = accessKeys.mine(scope, 'hotel');
      runtime.queryClient.setQueryData(accessKey, { permissionCodes: [] });
      const report = vi.spyOn(runtime, 'reportError').mockImplementation(() => {});
      const fetcher = vi.fn(async () => Response.json({ code, message: 'Denied' }, { status: 403 }));
      const stream = createNotificationRuntime(runtime, config.apiBaseUrl, fetcher)('hotel', 'staff');
      stream.start();
      await vi.waitFor(() => expect(runtime.queryClient.getQueryState(accessKey)?.isInvalidated).toBe(true));
      expect(report).not.toHaveBeenCalled();
      expect(fetcher).toHaveBeenCalledOnce();
      stream.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
    },
  );
  it('never opens notification endpoints for owners or another staff identity', () => {
    const runtime = createAppRuntime(config);
    const fetcher = vi.fn(async () => new Response());
    runtime.sessionStore.getState().establish(tokens);
    const identityKey = sessionKeys.identity(runtime.getSessionScope()!);
    runtime.queryClient.setQueryData(identityKey, { id: 'owner', type: 'OWNER' });
    const open = createNotificationRuntime(runtime, config.apiBaseUrl, fetcher);
    expect(() => open('hotel', 'owner')).toThrow('Staff identity');
    runtime.queryClient.setQueryData(identityKey, { id: 'staff', type: 'STAFF' });
    expect(() => open('hotel', 'other')).toThrow('Staff identity');
    expect(fetcher).not.toHaveBeenCalled();
    runtime.signIn.dispose();
    runtime.recovery.dispose();
  });
});
