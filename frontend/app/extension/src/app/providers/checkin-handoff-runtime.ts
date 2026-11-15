import { createCheckinHandoffSubscription, type CheckinHandoff } from '@repo/entities/checkin-group';
import { sessionKeys, type Identity } from '@repo/entities/session';
import { createEventStreamClient } from '@repo/shared/api';
import type { AppRuntime } from './runtime';

/** Reception scanner streams participate in the same credential rotation and logout lifecycle as chat. */
export function createCheckinHandoffRuntime(runtime: AppRuntime, baseUrl: string, streamFetch: typeof fetch) {
  return (accommodationId: string, staffId: string, onHandoff: (value: CheckinHandoff) => void) => {
    const scope = runtime.getSessionScope();
    const identity = scope ? runtime.queryClient.getQueryData<Identity>(sessionKeys.identity(scope)) : undefined;
    if (!scope || !identity || !['STAFF', 'OWNER'].includes(identity.type) || identity.id !== staffId)
      throw new Error('Staff identity is required');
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
        if (!current() || runtime.resources.cleaning) throw new Error('Check-in handoff session changed');
        return { Authorization: `Bearer ${runtime.sessionStore.getState().session?.accessToken ?? ''}` };
      },
    });
    const subscription = createCheckinHandoffSubscription({
      client,
      accommodationId,
      onHandoff: (value) => {
        if (current()) onHandoff(value);
      },
      onError: runtime.reportError,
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
          throw new Error('Check-in handoff session changed');
        restart();
      },
      dispose,
    };
  };
}
