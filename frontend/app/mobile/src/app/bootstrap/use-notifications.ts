import { useEffect, useRef, useState } from 'react';
import { taskKeys } from '@repo/entities/task';
import { AppState } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { isSubscriptionLockError } from '@repo/entities/access';
import { apiErrorCode, createEventStreamClient } from '@repo/shared/api';
import { accessKeys } from '@repo/entities/access';
import { staffKeys } from '@repo/entities/staff';
import { createNotificationSubscription, notificationKeys, type NotificationTarget } from '@repo/entities/notification';
import { isPushConfigured, subscribeAppLanguage, subscribeNativeNotifications } from '../../shared/platform';
import type { Message } from '@repo/shared/i18n';
import { describeError } from '../../shared/lib';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { scopedNotificationTarget } from './notification-navigation';

export function useNotifications(options: {
  runtime: Pick<
    PlatformRuntime,
    | 'queryClient'
    | 'getSessionScope'
    | 'resources'
    | 'communication'
    | 'reportError'
    | 'sessionStore'
    | 'isTransitioning'
    | 'telemetry'
  >;
  scope: string;
  accommodationId: string;
  recipientId: string | null;
  baseUrl: string;
  /** Keep notification taps available while the workspace waits for a work shift. */
  enabled?: boolean;
  /** Token registration is a write; existing streams may remain available during revalidation. */
  writesEnabled?: boolean;
  isWorkspaceReady?: () => boolean;
  isWriteEnabled?: () => boolean;
  onDutyRejected?: () => void;
  onOpen(target: NotificationTarget): Promise<void>;
}) {
  const { runtime, scope, accommodationId, recipientId, baseUrl, enabled = true } = options;
  const admission = useRef({
    isReady: options.isWorkspaceReady,
    canWrite: options.isWriteEnabled,
    reject: options.onDutyRejected,
  });
  admission.current = {
    isReady: options.isWorkspaceReady,
    canWrite: options.isWriteEnabled,
    reject: options.onDutyRejected,
  };
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const writesEnabled = options.writesEnabled ?? true;
  const writesEnabledRef = useRef(writesEnabled);
  writesEnabledRef.current = writesEnabled;
  const onOpen = useRef(options.onOpen);
  onOpen.current = options.onOpen;
  // A Message, not text: the consumer translates it so a language switch applies.
  const [error, setError] = useState<Message | null>(null);
  // Device push is optional: without it (no Google Play services, permission denied) the in-app inbox still works,
  // so a failed registration is a calm state of this device, not an error of the inbox.
  const [pushUnavailable, setPushUnavailable] = useState(false);
  const [availability, setAvailability] = useState(0);
  const retryPush = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!recipientId) return;
    let disposed = false;
    const current = () => !disposed && runtime.getSessionScope() === scope;
    const ready = () =>
      current() &&
      (admission.current.isReady?.() ?? true) &&
      enabledRef.current &&
      !runtime.isTransitioning &&
      !runtime.resources.cleaning;
    const report = (failure: unknown) => {
      if (ready()) setError(describeError(failure));
    };
    const unsubscribe = subscribeNativeNotifications({
      canPresent(data) {
        const target = scopedNotificationTarget(data, accommodationId, recipientId);
        return ready() && target?.recipientId === recipientId;
      },
      onReceived(data) {
        if (!ready() || !scopedNotificationTarget(data, accommodationId, recipientId)) return;
        void runtime.queryClient
          .invalidateQueries({ queryKey: notificationKeys.scope(scope, accommodationId) })
          .catch(report);
        void runtime.queryClient.invalidateQueries({ queryKey: taskKeys.scope(scope, accommodationId) }).catch(report);
      },
      async onResponse(data) {
        const target = scopedNotificationTarget(data, accommodationId, recipientId);
        if (!target || target.recipientId !== recipientId || !current() || runtime.isTransitioning) return;
        // App queues this destination until the shift gate opens; never fetch it here.
        await onOpen.current(target);
      },
      onError: report,
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [runtime, scope, accommodationId, recipientId]);
  useEffect(() => {
    if (!recipientId || !enabled) {
      setError(null);
      setPushUnavailable(false);
      return;
    }
    if (runtime.isTransitioning || runtime.resources.cleaning) {
      const timer = setTimeout(() => setAvailability((value) => value + 1), 50);
      return () => clearTimeout(timer);
    }
    let disposed = false;
    const generation = runtime.resources.generation;
    const current = () =>
      !disposed &&
      enabledRef.current &&
      (admission.current.isReady?.() ?? true) &&
      runtime.getSessionScope() === scope &&
      runtime.resources.generation === generation;
    const ready = () => current() && !runtime.isTransitioning && !runtime.resources.cleaning;
    // A hotel whose plan ended refuses its Staff inbox and push; the access read raises the lock dialog.
    const askAccess = () =>
      void runtime.queryClient.invalidateQueries({ queryKey: accessKeys.mine(scope, accommodationId) });
    const report = (failure: unknown) => {
      if (!current()) return;
      if (isSubscriptionLockError(failure)) askAccess();
      else if (apiErrorCode(failure) === 'WORK_SHIFT_REQUIRED') {
        admission.current.reject?.();
        void runtime.queryClient.invalidateQueries({ queryKey: staffKeys.myShift(scope, accommodationId) });
      } else setError(describeError(failure));
    };
    const refreshTasks = () => {
      if (ready())
        void runtime.queryClient.invalidateQueries({ queryKey: taskKeys.scope(scope, accommodationId) }).catch(report);
    };
    const refresh = () => {
      if (ready())
        void runtime.queryClient
          .invalidateQueries({ queryKey: notificationKeys.scope(scope, accommodationId) })
          .catch(report);
    };
    const stream = createNotificationSubscription({
      client: createEventStreamClient({
        baseUrl,
        fetcher: expoFetch as typeof fetch,
        telemetry: runtime.telemetry,
        getHeaders: () => {
          if (!ready()) throw new Error('Notification session changed');
          return { Authorization: `Bearer ${runtime.sessionStore.getState().session!.accessToken}` };
        },
      }),
      queryClient: runtime.queryClient,
      sessionScope: scope,
      accommodationId,
      recipientId,
      onError: report,
      onResync: refreshTasks,
    });
    const start = () => {
      if (ready() && AppState.currentState === 'active') void stream.start().catch(report);
    };
    const unregister = runtime.resources.register({ kind: 'stream', stop: stream.stop, restart: start });
    start();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        start();
        refresh();
      } else stream.stop();
    });
    let push: ReturnType<PlatformRuntime['communication']['push']> | undefined;
    let unsubscribeLanguage: (() => void) | undefined;
    try {
      push = runtime.communication.push(
        accommodationId,
        () => ready() && writesEnabledRef.current && (admission.current.canWrite?.() ?? true),
      );
      const registration = push;
      let registering = false;
      // A language switch during a registration still needs one more PUT with the new language.
      let pending = false;
      const registerPush = () => {
        if (!ready() || !writesEnabledRef.current) return;
        if (registering) {
          pending = true;
          return;
        }
        registering = true;
        pending = false;
        void registration
          .register()
          .then(() => {
            if (current()) setPushUnavailable(false);
          })
          .catch((failure: unknown) => {
            if (!current()) return;
            if (isSubscriptionLockError(failure)) {
              askAccess();
              return;
            }
            // A build without Firebase never receives push, so there is nothing missing to report (R6-21).
            setPushUnavailable(isPushConfigured());
            if (apiErrorCode(failure) === 'WORK_SHIFT_REQUIRED') admission.current.reject?.();
            runtime.reportError(failure);
          })
          .finally(() => {
            registering = false;
            if (pending) registerPush();
          });
      };
      retryPush.current = registerPush;
      // The backend localizes push copy from the registered language.
      unsubscribeLanguage = subscribeAppLanguage(registerPush);
      retryPush.current();
    } catch (failure) {
      setPushUnavailable(isPushConfigured());
      runtime.reportError(failure);
    }
    return () => {
      disposed = true;
      unsubscribeLanguage?.();
      retryPush.current = null;
      appState.remove();
      unregister();
      stream.stop();
      void push?.revoke().catch(runtime.reportError);
    };
  }, [runtime, scope, accommodationId, recipientId, baseUrl, availability, enabled]);
  useEffect(() => {
    if (writesEnabled) retryPush.current?.();
  }, [writesEnabled]);
  return { error, pushUnavailable, retry: () => retryPush.current?.() };
}
