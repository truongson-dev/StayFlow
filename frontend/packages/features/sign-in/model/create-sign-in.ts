import type { QueryClient } from '@tanstack/react-query';
import type { SessionStore } from '@repo/entities/session';
import { ApiRequestError, type HttpClient } from '@repo/shared/api';
import { createSignInApi } from '../api/sign-in-api';
import { SignInSupersededError } from '../lib/sign-in-superseded-error';
import { createSignInStore } from './store';
import { consoleCredentialsSchema, type ConsoleCredentials } from './sign-in.schema';
import { emailOtpCodeSchema, requestEmailOtpSchema, type RequestEmailOtpInput } from './sign-in.schema';

/** What the app's first signed-in screen needs, loaded right after the session exists. `type` is the role the person named, if any. */
export type PrepareSession = (account: { type: RequestEmailOtpInput['type'] }) => Promise<unknown>;

export interface SignInDependencies {
  client: HttpClient;
  sessionStore: SessionStore;
  queryClient: QueryClient;
  /**
   * Runs once the session exists; the code step stays `verifying-otp` until it settles, so the app paints its first
   * signed-in screen from warm cache instead of interim loading screens. A failure or a wait longer than
   * `prepareTimeoutMs` only ends the wait: the session is valid and the code is spent, so the app's own screen shows
   * the failed or pending load with its retry.
   */
  prepareSession?: PrepareSession;
  prepareTimeoutMs?: number;
}

const defaultPrepareTimeoutMs = 10_000;

/** Settles when `work` does or after `ms`, whichever is first; a throw, sync or async, settles it too. */
function settleWithin(work: () => Promise<unknown>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((done) => {
    timer = setTimeout(done, ms);
  });
  return Promise.race([
    new Promise<unknown>((resolve) => resolve(work())).then(
      () => undefined,
      () => undefined,
    ),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

/** One workflow per app runtime. Credentials are request arguments, never store state. */
export function createSignIn({
  client,
  sessionStore,
  queryClient,
  prepareSession,
  prepareTimeoutMs = defaultPrepareTimeoutMs,
}: SignInDependencies) {
  const now = sessionStore.now;
  const api = createSignInApi(client);
  const store = createSignInStore();
  let attempt = 0;
  let challengeRevision: number | null = null;
  let challengeType: RequestEmailOtpInput['type'] = undefined;
  function reset() {
    attempt += 1;
    challengeRevision = null;
    challengeType = undefined;
    store.setState({ status: 'idle', challengeId: null });
  }
  let observedRevision = sessionStore.getState().revision;
  let unsubscribe: (() => void) | undefined;
  // Reconnect after React effect replay without duplicating the session subscription.
  function connect() {
    if (unsubscribe) return;
    if (sessionStore.getState().revision !== observedRevision) reset();
    observedRevision = sessionStore.getState().revision;
    unsubscribe = sessionStore.subscribe((state) => {
      if (state.revision !== observedRevision) {
        observedRevision = state.revision;
        reset();
      }
    });
  }
  function dispose() {
    unsubscribe?.();
    unsubscribe = undefined;
  }
  // Standalone factories are active immediately; app providers also reconnect on setup.
  connect();
  function assertCurrent(revision: number, currentAttempt: number) {
    if (sessionStore.getState().revision !== revision || attempt !== currentAttempt) {
      throw new SignInSupersededError();
    }
  }
  return {
    store,
    reset,
    connect,
    dispose,
    async resolveConsoleAccounts(input: ConsoleCredentials) {
      const parsed = consoleCredentialsSchema.parse(input);
      reset();
      const revision = sessionStore.getState().revision;
      const currentAttempt = attempt;
      store.setState({ status: 'requesting-otp', challengeId: null });
      try {
        const response = await api.resolveConsoleAccounts(parsed);
        assertCurrent(revision, currentAttempt);
        store.setState({ status: 'idle', challengeId: null });
        return response.roles;
      } catch (error: unknown) {
        assertCurrent(revision, currentAttempt);
        reset();
        throw error;
      }
    },
    async requestEmailOtp(input: RequestEmailOtpInput) {
      const parsed = requestEmailOtpSchema.parse(input);
      sessionStore.getState().clear();
      const revision = sessionStore.getState().revision;
      const currentAttempt = ++attempt;
      store.setState({ status: 'requesting-otp', challengeId: null });
      try {
        await queryClient.cancelQueries();
        assertCurrent(revision, currentAttempt);
        queryClient.clear();
        const response = await api.requestEmailOtp(parsed);
        assertCurrent(revision, currentAttempt);
        challengeRevision = revision;
        challengeType = parsed.type;
        store.setState({ status: 'otp-required', challengeId: response.challengeId });
        return response;
      } catch (error: unknown) {
        assertCurrent(revision, currentAttempt);
        reset();
        throw error;
      }
    },
    async verifyEmailOtp(input: string) {
      const code = emailOtpCodeSchema.parse(input);
      const { challengeId, status } = store.getState();
      if (!challengeId || challengeRevision === null || status !== 'otp-required')
        throw new Error('No pending email OTP');
      const revision = challengeRevision;
      const currentAttempt = attempt;
      const type = challengeType;
      assertCurrent(revision, currentAttempt);
      store.setState({ status: 'verifying-otp' });
      let response;
      try {
        const requestStarted = now();
        response = await api.verifyEmailOtp(challengeId, code);
        assertCurrent(revision, currentAttempt);
        // Establishing bumps the session revision, which resets this workflow; preparation runs under the new one.
        sessionStore.getState().establish(response, 'human', requestStarted);
      } catch (error: unknown) {
        assertCurrent(revision, currentAttempt);
        // An uncertain transport failure may have consumed the one-use OTP. Never replay automatically.
        // The backend remains authoritative about wrong codes, expiry and attempt limits.
        if (error instanceof ApiRequestError && error.error.kind === 'validation') reset();
        else store.setState({ status: 'otp-required' });
        throw error;
      }
      if (prepareSession) {
        const established = sessionStore.getState().revision;
        const preparing = attempt;
        store.setState({ status: 'verifying-otp', challengeId: null });
        await settleWithin(() => prepareSession({ type }), prepareTimeoutMs);
        // A sign-out or a new sign-in meanwhile owns the store now.
        assertCurrent(established, preparing);
      }
      store.setState({ status: 'authenticated', challengeId: null });
      return response;
    },
  };
}

export type SignIn = ReturnType<typeof createSignIn>;
