import { useEffect, useState, type RefObject } from 'react';
import type { Message } from '@repo/shared/i18n';
import { describeError, isAppForeground, subscribeAppForeground } from '../../shared/lib';
import type { PlatformRuntime } from '../providers/platform-runtime';

/**
 * Refreshes the access token before it lapses while the app is in the foreground and revalidates the workspace reads
 * on return to the foreground. Returns the last refresh failure for the workspace to show.
 */
export function useSessionRefresh({
  runtime,
  scope,
  accommodationId,
  workspaceReadyRef,
}: {
  runtime: PlatformRuntime;
  scope: string;
  accommodationId: string;
  workspaceReadyRef: RefObject<boolean>;
}) {
  const [sessionError, setSessionError] = useState<Message | null>(null);
  useEffect(() => {
    let disposed = false;
    let nextAttempt = 0;
    async function checkSession() {
      const current = runtime.sessionStore.getState().session;
      if (!current || runtime.isTransitioning) return;
      if (runtime.sessionStore.now() < nextAttempt || runtime.sessionStore.accessRemainingMs() > 60000) return;
      nextAttempt = runtime.sessionStore.now() + 15000;
      try {
        await runtime.refreshSession.refresh();
        if (!disposed) setSessionError(null);
      } catch (error) {
        if (!disposed) setSessionError(describeError(error));
      }
    }
    const check = () => {
      void checkSession().catch((error) => {
        if (!disposed) setSessionError(describeError(error));
      });
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const updateTimer = (active: boolean) => {
      clearInterval(timer);
      timer = undefined;
      if (active) timer = setInterval(check, 1000);
    };
    updateTimer(isAppForeground());
    if (isAppForeground()) check();
    const stopWatching = subscribeAppForeground((active) => {
      updateTimer(active);
      if (active)
        void checkSession()
          .then(() => {
            if (!disposed && runtime.getSessionScope() === scope && !runtime.isTransitioning)
              return runtime.queryClient.invalidateQueries({
                refetchType: workspaceReadyRef.current ? 'active' : 'none',
              });
          })
          .catch((error) => {
            if (!disposed) setSessionError(describeError(error));
          });
    });
    return () => {
      disposed = true;
      clearInterval(timer);
      stopWatching();
    };
  }, [runtime, scope, accommodationId]);
  return sessionError;
}
