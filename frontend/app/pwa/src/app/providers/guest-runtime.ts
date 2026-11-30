import { createGuestDeviceSessionStore, sessionKeys, guestDeviceHeaders, type Identity } from '@repo/entities/session';
import { createConversationSubscription } from '@repo/entities/conversation';
import { downloadAttachment } from '@repo/features/download-attachment';
import { guestCredentialFromQr } from '@repo/features/adopt-guest-session';
import { createGuestDeviceSession } from '@repo/features/adopt-guest-device-session';
import { createProcessStepClient } from '@repo/features/record-process-step';
import {
  createHttpClient,
  createQueryClient,
  createEventStreamClient,
  type ApiResult,
  type ClientTelemetry,
  type HttpClient,
} from '@repo/shared/api';
import type { MultipartPort } from '@repo/shared/platform';
import {
  browserMultipart,
  saveGuestAttachment,
  createAttachmentPreview,
  getGuestLanguage,
  coordinateGuestCookieOperation,
  disableGuestPush,
  guestStepStorage,
  subscribeBrowserOnline,
} from '../../shared/platform';

/** A periodic server check; the opaque cookie's expiry/actual stay is never inferred in JavaScript. */
export const STAY_RECHECK_MS = 5 * 60 * 1000;
const DEVICE_REQUEST_TIMEOUT_MS = 10_000;
function endsStay(code: string | undefined) {
  return code === 'AUTHENTICATION_STAY_ENDED';
}

export function createGuestRuntime({
  baseUrl,
  fetcher = fetch,
  multipart = browserMultipart,
  subscribeOnline = subscribeBrowserOnline,
  telemetry,
}: {
  baseUrl: string;
  fetcher?: typeof fetch;
  multipart?: MultipartPort;
  /** Calls its argument whenever the network is back; returns the cancel. The browser's `online` event by default. */
  subscribeOnline?: (online: () => void) => () => void;
  telemetry?: ClientTelemetry;
}) {
  const sessionStore = createGuestDeviceSessionStore();
  const queryClient = createQueryClient();
  let deviceSignal: AbortSignal | undefined;
  const coordinate = <T>(run: () => Promise<T>) =>
    coordinateGuestCookieOperation(baseUrl, async () => {
      const timeout = new AbortController();
      const timer = setTimeout(
        () => timeout.abort(new DOMException('Guest session request timed out', 'TimeoutError')),
        DEVICE_REQUEST_TIMEOUT_MS,
      );
      deviceSignal = timeout.signal;
      try {
        return await run();
      } finally {
        clearTimeout(timer);
        deviceSignal = undefined;
      }
    });
  const deviceFetch: typeof fetch = (input, init) => {
    const signals = [init?.signal, deviceSignal].filter((signal): signal is AbortSignal => Boolean(signal));
    return fetcher(input, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: signals.length ? AbortSignal.any(signals) : undefined,
    });
  };
  const publicClient = createHttpClient({
    baseUrl,
    fetcher: deviceFetch,
    getHeaders: () => guestDeviceHeaders,
    getLanguage: getGuestLanguage,
    telemetry,
  });
  const guest = createGuestDeviceSession({ client: publicClient, sessionStore, queryClient, coordinate });
  const contexts = new Set<() => void>();
  let disposed = false;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let stayEnded = false;
  const getSessionScope = () => (sessionStore.getState().session ? `guest-${sessionStore.getState().scopeId}` : null);
  const reset = () => guest.reset();
  const leave = async () => {
    await guest.leave();
  };
  function endStay() {
    stayEnded = true;
    reset();
  }
  function scheduleRecheck() {
    clearTimeout(expiryTimer);
    const scope = getSessionScope();
    if (disposed || !scope) return;
    expiryTimer = setTimeout(() => void recheckStay(scope), STAY_RECHECK_MS);
  }
  async function restore() {
    if (disposed) throw new Error('Guest runtime is disposed');
    return guest.restore();
  }
  async function recheckStay(scope: string) {
    if (disposed || getSessionScope() !== scope) return;
    try {
      await restore();
    } catch {
      /* Read/network failure preserves the verified scope; ended reason is published by the store. */
    }
    if (!disposed && getSessionScope() === scope) scheduleRecheck();
  }
  const unsubscribe = sessionStore.subscribe((state, previous) => {
    if (state.endReason === 'stay-ended' && state.scopeId !== previous.scopeId) stayEnded = true;
    if (state.session) queryClient.setQueryData(sessionKeys.identity(`guest-${state.scopeId}`), state.session.identity);
    if (state.scopeId !== previous.scopeId) {
      if (previous.session) void disableGuestPush().catch(() => undefined);
      for (const stop of [...contexts]) stop();
      scheduleRecheck();
    }
  });
  async function adoptQr(input: string) {
    if (disposed) throw new Error('Guest runtime is disposed');
    stayEnded = false;
    let candidate;
    try {
      candidate = guestCredentialFromQr(input);
    } catch (cause) {
      guest.supersede();
      throw cause;
    }
    return guest.adopt(candidate);
  }
  function operations() {
    const sessionScope = getSessionScope();
    const identity = sessionScope ? queryClient.getQueryData<Identity>(sessionKeys.identity(sessionScope)) : undefined;
    if (disposed || !sessionScope || !identity?.accommodationId || identity.type !== 'GUEST')
      throw new Error('Verified guest session required');
    const accommodationId = identity.accommodationId;
    const controller = new AbortController();
    const subscriptions = new Set<() => void>();
    const previews = new Set<() => void>();
    let authorizationCheck: Promise<void> | undefined;
    const active = () => !disposed && !controller.signal.aborted && getSessionScope() === sessionScope;
    const headers = () => {
      if (!active()) throw new Error('Guest operation scope expired');
      return { ...guestDeviceHeaders, 'X-StayFlow-Guest-Stay': identity!.id };
    };
    async function recheckAuthorization() {
      if (authorizationCheck) return authorizationCheck;
      authorizationCheck = (async () => {
        try {
          await restore();
        } catch {
          /* A failed read does not revoke a device or another tab's stay. */
        }
        const restored = sessionStore.getState().session?.identity;
        if (!active()) return;
        if (
          !restored ||
          restored.type !== 'GUEST' ||
          restored.id !== identity!.id ||
          restored.accommodationId !== accommodationId
        )
          reset();
      })().finally(() => {
        authorizationCheck = undefined;
      });
      return authorizationCheck;
    }
    const scopedFetch: typeof fetch = async (input, init) => {
      if (!active()) throw new DOMException('Guest operation scope expired', 'AbortError');
      const signal = init?.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal;
      const response = await fetcher(input, { ...init, signal, credentials: 'same-origin', cache: 'no-store' });
      if (!active()) throw new DOMException('Guest operation scope expired', 'AbortError');
      if (response.status === 401) {
        const code = await response
          .clone()
          .json()
          .then((body: { code?: unknown }) => body?.code)
          .catch(() => undefined);
        if (endsStay(typeof code === 'string' ? code : undefined)) endStay();
        else reset();
      } else if (response.status === 403) await recheckAuthorization();
      return response;
    };
    const transport = createHttpClient({
      baseUrl,
      fetcher: scopedFetch,
      getHeaders: headers,
      getLanguage: getGuestLanguage,
      telemetry,
    });
    const guard = async <T>(promise: Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
      const result = await promise;
      return active() ? result : { ok: false, error: { kind: 'aborted', message: 'Guest operation scope expired' } };
    };
    const client: HttpClient = {
      request: (path, schema, init) => guard(transport.request(path, schema, init)),
      requestVoid: (path, init) => guard(transport.requestVoid(path, init)),
      requestBlob: (path, init) => guard(transport.requestBlob(path, init)),
    };
    const streamClient = createEventStreamClient({ baseUrl, fetcher: scopedFetch, getHeaders: headers, telemetry });
    const steps = createProcessStepClient({ client, storage: guestStepStorage, scope: sessionScope });
    // Steps that waited for the network when this tab last closed go out now, and again whenever it is back.
    void steps.flush();
    const stopOnlineFlush = subscribeOnline(() => void steps.flush());
    function dispose() {
      controller.abort();
      stopOnlineFlush();
      steps.dispose();
      for (const stop of subscriptions) stop();
      subscriptions.clear();
      for (const release of [...previews]) release();
      contexts.delete(dispose);
      void queryClient.cancelQueries({ predicate: (query) => query.queryKey.includes(sessionScope!) });
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'session' && query.queryKey.includes(sessionScope!),
      });
    }
    contexts.add(dispose);
    return {
      identity,
      steps,
      dependencies: {
        client,
        queryClient,
        sessionScope,
        accommodationId,
        multipart,
        getSessionScope: () => (active() ? sessionScope : null),
        getScope: () => (active() ? sessionScope : null),
      },
      subscribeChannel(channelId: string, onError?: (error: unknown) => void) {
        if (!active()) throw new Error('Guest operation scope expired');
        const subscription = createConversationSubscription({
          client: streamClient,
          queryClient,
          sessionScope,
          accommodationId,
          channelId,
          onError,
        });
        const stop = () => {
          subscription.stop();
          subscriptions.delete(stop);
        };
        subscriptions.add(stop);
        void subscription.start();
        return stop;
      },
      async loadMessageAttachment(channelId: string, messageId: string, attachmentId: string) {
        const blob = await downloadAttachment(
          { client, accommodationId },
          { kind: 'message', channelId, messageId, attachmentId },
          controller.signal,
        );
        if (!active()) throw new Error('Guest operation scope expired');
        const preview = createAttachmentPreview(blob);
        const release = () => {
          preview.dispose();
          previews.delete(release);
        };
        previews.add(release);
        return { url: preview.url, dispose: release };
      },
      async downloadMessageAttachment(channelId: string, messageId: string, attachmentId: string, filename: string) {
        const blob = await downloadAttachment(
          { client, accommodationId },
          { kind: 'message', channelId, messageId, attachmentId },
          controller.signal,
        );
        if (active()) saveGuestAttachment(blob, filename);
      },
      dispose,
    };
  }
  return {
    sessionStore,
    queryClient,
    getSessionScope,
    adoptQr,
    restore,
    reset,
    leave,
    /** Whether the session that just ended ended with its stay; reading it resets it. */
    takeStayEnded() {
      const ended = stayEnded;
      stayEnded = false;
      return ended;
    },
    operations,
    async dispose() {
      disposed = true;
      clearTimeout(expiryTimer);
      unsubscribe();
      for (const stop of [...contexts]) stop();
      guest.dispose();
    },
  };
}
export type GuestRuntime = ReturnType<typeof createGuestRuntime>;
export type GuestOperations = ReturnType<GuestRuntime['operations']>;
