import { runAbortable } from '@repo/shared/lib';
import type { HttpClient } from '@repo/shared/api';
import type { PushTokenPort, StoragePort } from '@repo/shared/platform';
import type { Locale } from '@repo/shared/i18n';
import { createPushDeviceActions, deviceIdSchema } from '../api/push-api';

export interface PushRegistrationDependencies {
  client: HttpClient;
  accommodationId: string;
  tokens: PushTokenPort;
  storage: StoragePort;
  createDeviceId: () => string;
  onError?: (error: unknown) => void;
  /** App defers token rotation while authentication credentials are rotating. */
  waitForCredentials?: (signal: AbortSignal) => Promise<void>;
  /** Registration and rotations share admission; revoke remains available for cleanup. */
  canRegister?: () => boolean;
  /** In-app language the backend uses for push copy; the app calls `register` again after a change. */
  getLanguage?: () => Locale;
}
/** Persist only stable device ID; never persist FCM or authentication tokens.
 * App must await revoke before clearing Bearer credentials or changing accounts.
 */
export function createPushDeviceRegistration({
  client,
  accommodationId,
  tokens,
  storage,
  createDeviceId,
  onError,
  waitForCredentials,
  getLanguage,
  canRegister = () => true,
}: PushRegistrationDependencies) {
  const actions = createPushDeviceActions(client, accommodationId);
  let generation = 0;
  let active = new AbortController();
  let stop: (() => void) | undefined;
  let deviceId: string | undefined;
  let attempted = false;
  let latestToken: string | undefined;
  let tokenVersion = 0;
  let registeredToken: string | undefined;
  let registeredLanguage: Locale | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const pending = queue.then(operation);
    queue = pending.catch(() => undefined);
    return pending;
  }
  async function getDeviceId() {
    if (deviceId) return deviceId;
    const saved = await storage.get('stayflow.push.device-id');
    deviceId = deviceIdSchema.parse(saved ?? createDeviceId());
    if (saved === null) await storage.set('stayflow.push.device-id', deviceId);
    return deviceId;
  }
  async function update(token: string, epoch: number, version: number) {
    if (epoch !== generation || !canRegister()) return;
    if (waitForCredentials) await runAbortable(waitForCredentials, { signal: active.signal, timeoutMs: 30000 });
    if (
      epoch !== generation ||
      version !== tokenVersion ||
      (token === registeredToken && getLanguage?.() === registeredLanguage) ||
      !canRegister()
    )
      return;
    const id = await runAbortable(() => getDeviceId(), { signal: active.signal, timeoutMs: 3000 });
    if (
      epoch !== generation ||
      version !== tokenVersion ||
      (token === registeredToken && getLanguage?.() === registeredLanguage) ||
      !canRegister()
    )
      return;
    // A timeout may occur after backend commits: revoke must still be attempted.
    attempted = true;
    const language = getLanguage?.();
    await runAbortable((signal) => actions.register(id, token, language, signal), {
      signal: active.signal,
      timeoutMs: 3000,
    });
    if (epoch === generation) {
      registeredToken = token;
      registeredLanguage = language;
    }
  }
  function register() {
    const epoch = ++generation;
    active.abort();
    active = new AbortController();
    stop?.();
    // Retain rotations and their registration result across admission/language retries.
    stop = tokens.subscribe((token) => {
      if (epoch !== generation || token === latestToken) return;
      latestToken = token;
      const version = ++tokenVersion;
      void enqueue(() => update(token, epoch, version)).catch((error: unknown) => onError?.(error));
    });
    return enqueue(async () => {
      if (epoch !== generation) return;
      try {
        const initial = await runAbortable(() => tokens.getToken(), { signal: active.signal, timeoutMs: 30000 });
        // A token rotation while permissions/getToken were pending is newer.
        await update(latestToken ?? initial, epoch, tokenVersion);
      } catch (error) {
        if (epoch === generation) {
          stop?.();
          stop = undefined;
        }
        throw error;
      }
    });
  }
  function revoke() {
    ++generation;
    active.abort();
    stop?.();
    stop = undefined;
    latestToken = undefined;
    tokenVersion = 0;
    registeredToken = undefined;
    registeredLanguage = undefined;
    return enqueue(async () => {
      if (!attempted || !deviceId) return;
      const id = deviceId;
      await runAbortable((signal) => actions.revoke(id, signal), { timeoutMs: 3000 });
      attempted = false;
    });
  }
  return { register, revoke };
}
