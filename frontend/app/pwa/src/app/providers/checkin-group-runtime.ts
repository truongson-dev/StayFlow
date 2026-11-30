import { checkinGroupKeys, type CreatedCheckinGroup } from '@repo/entities/checkin-group';
import { createCheckinGroupTokenStore } from '@repo/features/declare-checkin-group';
import {
  createHttpClient,
  createQueryClient,
  type ApiResult,
  type ClientTelemetry,
  type HttpClient,
} from '@repo/shared/api';
import type { StoragePort } from '@repo/shared/platform';
import {
  browserStorage,
  checkinRemovalStorage,
  getGuestLanguage,
  subscribeBrowserStorageKey,
} from '../../shared/platform';

export type CheckinGroupRuntimeState =
  | { status: 'restoring' }
  /** `lost`: the stored token was refused, the group expired or was used. */
  | { status: 'none'; lost?: boolean }
  | { status: 'active'; scope: string; client: HttpClient };
type ActiveCheckinGroup = Extract<CheckinGroupRuntimeState, { status: 'active' }>;

/**
 * Pre-check-in lifecycle, separate from the stay QR session: its own query cache and its own credential, the
 * `X-Group-Token` of one declared group. Only that token is persisted (per accommodation); every declared person is
 * read back from the server into this in-memory cache and dropped with the scope.
 */
export function createCheckinGroupRuntime({
  baseUrl,
  accommodationId,
  fetcher = fetch,
  storage = browserStorage,
  now = Date.now,
  subscribeStorage = storage === browserStorage ? subscribeBrowserStorageKey : undefined,
  telemetry,
}: {
  baseUrl: string;
  accommodationId: string;
  fetcher?: typeof fetch;
  telemetry?: ClientTelemetry;
  storage?: StoragePort;
  now?: () => number;
  subscribeStorage?: (key: string, onChange: (previous: string | null, next: string | null) => void) => () => void;
}) {
  const queryClient = createQueryClient();
  const tokens = createCheckinGroupTokenStore(storage, now);
  const removalTokens = createCheckinGroupTokenStore(storage === browserStorage ? checkinRemovalStorage : storage, now);
  const listeners = new Set<() => void>();
  const noStore: typeof fetch = (input, init) => fetcher(input, { ...init, cache: 'no-store' });
  /** Group creation carries no token at all. */
  const publicClient = createHttpClient({ baseUrl, fetcher: noStore, getLanguage: getGuestLanguage, telemetry });
  let state: CheckinGroupRuntimeState = { status: 'restoring' };
  let generation = 0;
  let disposed = false;
  let activeToken: string | null = null;
  let ending: (() => void) | null = null;

  const publish = (next: CheckinGroupRuntimeState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const dropScope = (scope: string) => {
    void queryClient.cancelQueries({ queryKey: checkinGroupKeys.scope(scope, accommodationId) });
    queryClient.removeQueries({ queryKey: checkinGroupKeys.scope(scope, accommodationId) });
  };

  /** Opens the scope of [token]; the caller publishes it. */
  function activate(token: string): ActiveCheckinGroup {
    activeToken = token;
    const current = ++generation;
    const scope = `group-${current}`;
    const controller = new AbortController();
    const active = () => !disposed && current === generation;
    const scopedFetch: typeof fetch = async (input, init) => {
      if (!active()) throw new DOMException('Check-in group scope ended', 'AbortError');
      const signal = init?.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal;
      const response = await noStore(input, { ...init, signal });
      // Unknown or expired token: the group can no longer be reached from this device.
      if (response.status === 401 && active()) await forget(true);
      return response;
    };
    const transport = createHttpClient({
      baseUrl,
      fetcher: scopedFetch,
      getHeaders: () => ({ 'X-Group-Token': token }),
      getLanguage: getGuestLanguage,
      telemetry,
    });
    const guard = async <T>(promise: Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
      const result = await promise;
      return active() ? result : { ok: false, error: { kind: 'aborted', message: 'Check-in group scope ended' } };
    };
    const client: HttpClient = {
      request: (path, schema, init) => guard(transport.request(path, schema, init)),
      requestVoid: (path, init) => guard(transport.requestVoid(path, init)),
      requestBlob: (path, init) => guard(transport.requestBlob(path, init)),
    };
    const unwatch = subscribeStorage
      ? tokens.watchRemoval(accommodationId, token, subscribeStorage, () => {
          if (!active()) return;
          endScope();
          publish({ status: 'none', lost: false });
        })
      : () => undefined;
    ending = () => {
      unwatch();
      controller.abort();
      dropScope(scope);
    };
    return { status: 'active', scope, client };
  }
  const endScope = () => {
    activeToken = null;
    ending?.();
    ending = null;
    generation++;
  };

  async function restore() {
    const token = await tokens.recall(accommodationId);
    if (disposed || state.status !== 'restoring') return;
    if (token) publish(activate(token));
    else publish({ status: 'none' });
  }

  /**
   * Keeps the one-time token from `POST checkin-groups` and opens a fresh scope for it. [preload] reads in that scope
   * before it is shown, so the declaration replaces the form in one step instead of flashing its loading state.
   */
  async function adopt(created: CreatedCheckinGroup, preload?: (group: ActiveCheckinGroup) => Promise<unknown>) {
    if (disposed) return;
    endScope();
    const group = activate(created.groupToken);
    const current = generation;
    const remembering = tokens.remember(accommodationId, created.groupToken);
    if (preload) await Promise.allSettled([preload(group), remembering]);
    if (!disposed && current === generation) publish(group);
    await remembering;
  }

  /** Stores the group expiry beside the token, so a stale token is dropped without a request. */
  async function rememberExpiry(expiresAt: string, expectedScope?: string) {
    if (disposed || state.status !== 'active' || (expectedScope && expectedScope !== state.scope)) return;
    const token = activeToken;
    if (token) await tokens.updateExpiry(accommodationId, token, expiresAt);
  }

  async function forget(lost = false) {
    const token = activeToken;
    const current = generation;
    if (!token) return;
    if (lost) {
      // Invalid credentials end their in-memory scope even when browser persistence is unavailable.
      endScope();
      if (!disposed) publish({ status: 'none', lost: true });
      await tokens.forget(accommodationId, token).catch(() => undefined);
      return;
    }
    // Preserve the QR/scope on failure, so the confirmation can report it and allow another attempt.
    await removalTokens.forget(accommodationId, token);
    if (disposed || generation !== current) return;
    endScope();
    publish({ status: 'none', lost: false });
  }

  return {
    accommodationId,
    queryClient,
    publicClient,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    restore,
    adopt,
    rememberExpiry,
    forget,
    dispose() {
      disposed = true;
      endScope();
      listeners.clear();
      queryClient.clear();
    },
  };
}
export type CheckinGroupRuntime = ReturnType<typeof createCheckinGroupRuntime>;
