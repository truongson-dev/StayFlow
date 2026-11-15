import {
  createNotificationSubscription,
  EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
  notificationArrivalReader,
  readNotificationArrivals,
  unreadNotificationCountQueryOptions,
  type Notification,
  type NotificationCheckpoint,
} from '@repo/entities/notification';
import { identityQueryOptions } from '@repo/entities/session';
import { myWorkShiftQueryOptions, workShiftRemainingMs } from '@repo/entities/staff';
import { sessionStorageKey } from '@repo/features/remember-session';
import { isSubscriptionLockError } from '@repo/entities/access';
import { apiErrorCode, createEventStreamClient } from '@repo/shared/api';
import { notificationIconUri } from '@di/ui/assets';
import {
  createBrowserNotificationAlerts,
  createBrowserSessionStorage,
  createBrowserTransientStorage,
  installNotificationWorkerEvents,
} from '../../shared/platform';
import { createAppRuntime } from '../providers/runtime';
import { extensionTelemetry } from '../providers/client-telemetry';
import { appConfig } from '../config';

interface Alert {
  staffId: string;
  accommodationId: string;
  notification: Notification;
}
interface InboxState {
  recipient: string;
  checkpoint: NotificationCheckpoint | null;
  alerts: Record<string, Alert>;
  pending: Alert | null;
}
const stateKey = 'stayflow.notification.inbox.v1';

/** One worker coordinates all UI windows; no UI lifetime owns notification delivery. */
export function installNotificationBackground() {
  const platform = createBrowserNotificationAlerts();
  const transient = createBrowserTransientStorage();
  const runtime = createAppRuntime(appConfig, {
    telemetry: extensionTelemetry(appConfig.apiBaseUrl),
    persistence: { storage: createBrowserSessionStorage(), key: sessionStorageKey(appConfig.apiBaseUrl, 'global') },
  });
  const remembered = runtime.rememberedSession!;
  let stream: ReturnType<typeof createNotificationSubscription> | null = null;
  let streamToken = '';
  let queued: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let repeat = false;
  let state: InboxState | null = null;
  let loaded = false;
  const persist = () => transient.set(stateKey, JSON.stringify(state));
  const stopStream = () => {
    stream?.stop();
    stream = null;
    streamToken = '';
  };
  async function suspend() {
    stopStream();
    for (const id of Object.keys(state?.alerts ?? {})) await platform.clear(id);
    if (state) {
      state.alerts = {};
      state.pending = null;
      await persist();
    }
    await platform.badge(0);
  }
  const wake = () => {
    if (queued !== undefined) return;
    // Coalesce a burst of resyncs into one inbox read and one audible alert.
    queued = setTimeout(() => {
      queued = undefined;
      void reconcile();
    }, 500);
  };
  async function clear() {
    stopStream();
    for (const id of Object.keys(state?.alerts ?? {})) await platform.clear(id);
    state = null;
    await transient.remove(stateKey);
    await platform.badge(0);
  }
  async function scan() {
    if (!loaded) {
      const raw = await transient.get(stateKey);
      if (raw) {
        try {
          state = JSON.parse(raw) as InboxState | null;
        } catch {
          state = null;
        }
      }
      loaded = true;
    }
    if (remembered.store.getState().status !== 'ready') {
      await remembered.restore();
    }
    if (remembered.store.getState().status !== 'ready') return;
    if (!runtime.getSessionScope()) {
      await clear();
      return;
    }
    if (runtime.sessionStore.accessRemainingMs() < 60_000) await runtime.refreshSession.refresh();
    const scope = runtime.getSessionScope();
    if (!scope) {
      await clear();
      return;
    }
    const identity = await runtime.queryClient.fetchQuery(identityQueryOptions(runtime.client, scope));
    if (runtime.getSessionScope() !== scope) return;
    if (identity.type !== 'STAFF' || !identity.accommodationId) {
      await clear();
      return;
    }
    const accommodationId = identity.accommodationId;
    const recipient = JSON.stringify([identity.id, accommodationId]);
    if (state?.recipient !== recipient) {
      await clear();
      state = { recipient, checkpoint: null, alerts: {}, pending: null };
    }
    const current = () => runtime.getSessionScope() === scope && state?.recipient === recipient;
    if (!identity.roleCodes.includes('manager')) {
      // The worker has its own query cache; verify current duty even while all UI windows are closed.
      const duty = await runtime.queryClient.fetchQuery(
        myWorkShiftQueryOptions(runtime.client, scope, accommodationId, runtime.sessionStore.now),
      );
      if (!current()) return;
      if (workShiftRemainingMs(duty, runtime.sessionStore.now()) <= 0) {
        await suspend();
        return;
      }
    }
    const token = runtime.sessionStore.getState().session!.accessToken;
    if (streamToken !== token) {
      stopStream();
      streamToken = token;
      stream = createNotificationSubscription({
        client: createEventStreamClient({
          baseUrl: appConfig.apiBaseUrl,
          telemetry: runtime.telemetry,
          getHeaders: () => ({ Authorization: `Bearer ${token}` }),
        }),
        queryClient: runtime.queryClient,
        sessionScope: scope,
        accommodationId: accommodationId,
        recipientId: identity.id,
        onResync: wake,
        onError(error) {
          if (!current()) return;
          // A plan lock is answered like a closed shift: the next scan finds the refusal and suspends delivery.
          if (apiErrorCode(error) === 'WORK_SHIFT_REQUIRED' || isSubscriptionLockError(error)) {
            stopStream();
            wake();
          } else runtime.reportError(error);
        },
      });
      void stream.start().catch(runtime.reportError);
    }
    const arrivalReader = notificationArrivalReader(
      runtime.client,
      accommodationId,
      EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
    );
    const result = await readNotificationArrivals(async (cursor) => {
      if (!current()) throw new Error('Notification session changed');
      // A phone-only hand-over and an Owner's Console-only ticket notice raise no desktop alert and no badge here;
      // clicking an alert would read it.
      return arrivalReader(cursor);
    }, state!.checkpoint);
    const unread = await runtime.queryClient.fetchQuery({
      ...unreadNotificationCountQueryOptions(
        runtime.client,
        scope,
        accommodationId,
        EXTENSION_EXCLUDED_NOTIFICATION_KINDS,
      ),
      staleTime: 0,
    });
    if (!current()) return;
    state!.checkpoint = result.checkpoint;
    await persist();
    await platform.badge(unread.count);
    await platform.broadcast({ type: 'NOTIFICATION_UPDATED', staffId: identity.id, accommodationId: accommodationId });
    if (!result.items.length || !current()) return;
    const newest = result.items[0]!;
    const alert: Alert = { staffId: identity.id, accommodationId: accommodationId, notification: newest };
    const id = `stayflow.notification.${newest.id}`;
    state!.alerts[id] = alert;
    // Bound browser click metadata without retaining a second permanent inbox.
    const obsolete = Object.keys(state!.alerts).slice(0, -100);
    for (const old of obsolete) {
      delete state!.alerts[old];
      await platform.clear(old);
    }
    await persist();
    if (!current()) return;
    await platform
      .show(
        id,
        newest.title,
        result.items.length > 1 ? `${newest.body} (+${result.items.length - 1})` : newest.body,
        notificationIconUri,
      )
      .catch(runtime.reportError);
    if (!current()) {
      await platform.clear(id);
      return;
    }
    if ((await platform.soundEnabled()) && current()) await platform.playSound();
  }
  function reconcile(): Promise<void> {
    if (running) {
      repeat = true;
      return running;
    }
    running = (async () => {
      do {
        repeat = false;
        await scan();
      } while (repeat);
    })()
      .catch(async (error: unknown) => {
        // A hotel without a usable plan refuses its Staff inbox, so the worker goes quiet like off duty.
        if (apiErrorCode(error) === 'WORK_SHIFT_REQUIRED' || isSubscriptionLockError(error)) await suspend();
        else runtime.reportError(error);
      })
      .finally(() => {
        running = null;
      });
    return running;
  }
  installNotificationWorkerEvents({
    wake,
    onError: runtime.reportError,
    async clicked(id) {
      await reconcile();
      const alert = state?.alerts[id];
      if (!alert || !state) return false;
      state.pending = alert;
      await persist();
      return true;
    },
    async request(message) {
      if (message.type === 'NOTIFICATION_TEST') {
        await platform.playSound();
        return { ok: true };
      }
      if (message.type === 'NOTIFICATION_SOUND') {
        if (typeof message.enabled !== 'boolean') throw new Error('Invalid notification preference');
        await platform.setSoundEnabled(message.enabled);
      }
      if (message.type === 'NOTIFICATION_SETTINGS' || message.type === 'NOTIFICATION_SOUND')
        return { ok: true, enabled: await platform.soundEnabled() };
      await reconcile();
      if (message.type === 'NOTIFICATION_PENDING') return { ok: true, pending: state?.pending ?? null };
      if (message.type === 'NOTIFICATION_ACK' && state && state.pending?.notification.id === message.id) {
        state.pending = null;
        await persist();
      }
      return { ok: true };
    },
  });
  remembered.connect();
  remembered.store.subscribe(wake);
  runtime.sessionStore.subscribe(() => {
    stopStream();
    wake();
  });
  void platform.schedule().catch(runtime.reportError);
  wake();
}
