import { createNotificationSubscription } from '@repo/entities/notification';
import { sessionKeys, type Identity } from '@repo/entities/session';
import { accessKeys } from '@repo/entities/access';
import { isSubscriptionLockError } from '@repo/entities/access';
import { apiErrorCode, createEventStreamClient } from '@repo/shared/api';
import { staffKeys } from '@repo/entities/staff';
import { taskKeys } from '@repo/entities/task';
import type { AppRuntime } from './runtime';

/** Staff inbox streams participate in the same credential rotation and logout lifecycle as chat. */
export function createNotificationRuntime(runtime: AppRuntime, baseUrl: string, streamFetch: typeof fetch) {
  return (accommodationId: string, staffId: string) => {
    const scope = runtime.getSessionScope();
    const identity = scope ? runtime.queryClient.getQueryData<Identity>(sessionKeys.identity(scope)) : undefined;
    if (!scope || identity?.type !== 'STAFF' || identity.id !== staffId) throw new Error('Staff identity is required');
    if (runtime.isTransitioning || runtime.resources.cleaning) throw new Error('Session transition is in progress');
    const generation = runtime.resources.generation;
    let disposed = false;
    const current = () =>
      !disposed && runtime.getSessionScope() === scope && runtime.resources.generation === generation;
    const client = createEventStreamClient({
      baseUrl,
      fetcher: streamFetch,
      telemetry: runtime.telemetry,
      getHeaders: () => {
        if (!current() || runtime.resources.cleaning) throw new Error('Notification session changed');
        return { Authorization: `Bearer ${runtime.sessionStore.getState().session?.accessToken ?? ''}` };
      },
    });
    const subscription = createNotificationSubscription({
      client,
      queryClient: runtime.queryClient,
      sessionScope: scope,
      accommodationId,
      recipientId: staffId,
      onResync() {
        if (!current()) return;
        void runtime.queryClient.invalidateQueries({ queryKey: taskKeys.scope(scope, accommodationId) });
      },
      onError(error) {
        if (!current()) return;
        if (apiErrorCode(error) === 'WORK_SHIFT_REQUIRED') {
          void runtime.queryClient.invalidateQueries({ queryKey: staffKeys.myShift(scope, accommodationId) });
        } else if (isSubscriptionLockError(error)) {
          // The access read raises the lock dialog; the refused stream is not an error to report.
          void runtime.queryClient.invalidateQueries({ queryKey: accessKeys.mine(scope, accommodationId) });
        } else runtime.reportError(error);
      },
    });
    const restart = () => {
      if (current()) void subscription.start().catch(runtime.reportError);
    };
    const unregister = runtime.resources.register({ kind: 'stream', stop: subscription.stop, restart });
    const unsubscribe = runtime.sessionStore.subscribe(() => {
      if (runtime.getSessionScope() !== scope) dispose();
    });
    function dispose() {
      if (disposed) return;
      disposed = true;
      subscription.stop();
      unregister();
      unsubscribe();
    }
    return {
      start() {
        if (!current() || runtime.isTransitioning || runtime.resources.cleaning)
          throw new Error('Notification session changed');
        restart();
      },
      dispose,
    };
  };
}
