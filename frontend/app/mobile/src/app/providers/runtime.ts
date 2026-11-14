import { createSessionResources } from './session-resources';
import { myAccessQueryOptions } from '@repo/entities/access';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import { createRecoverPassword } from '@repo/features/recover-password';
import { createSessionStore, identityQueryOptions } from '@repo/entities/session';
import { createSignIn } from '@repo/features/sign-in';
import { createSignOut } from '@repo/features/sign-out';
import { createRememberSession } from '@repo/features/remember-session';
import type { CoordinatedStoragePort } from '@repo/shared/platform';
import { createCredentialRecovery, createRefreshSession, requestSessionRefresh } from '@repo/features/refresh-session';
import { createHttpClient, createQueryClient, type HttpClientOptions } from '@repo/shared/api';
import type { AppConfig } from '@repo/shared/config';

/** Composition belongs to the app: features never import their sibling features. */
export function createAppRuntime(
  config: AppConfig,
  options: Pick<HttpClientOptions, 'fetcher' | 'onRequestStart' | 'telemetry'> & {
    onError?: (error: unknown) => void;
    now?: () => number;
    persistence?: { storage: CoordinatedStoragePort; key: string };
    /** Present in mobile builds, even when empty, so sign-in can warm the first workspace screen before revealing it. */
    accommodationId?: string;
    /** Sent as Accept-Language so backend copy follows the in-app language. */
    getLanguage?: () => string;
  } = {},
) {
  const queryClient = createQueryClient();
  const sessionStore = createSessionStore(options.now);
  /** A 401 on an authenticated request renews credentials through the app's refresh transition, then resends once. */
  const recoverCredentials = createCredentialRecovery({ sessionStore, refresh: () => refreshCredentials() });
  const client = createHttpClient({
    baseUrl: config.apiBaseUrl,
    fetcher: options.fetcher,
    onRequestStart: options.onRequestStart,
    getLanguage: options.getLanguage,
    telemetry: options.telemetry,
    recoverCredentials,
    getHeaders: async (): Promise<Record<string, string>> => {
      const initialScope = sessionStore.getState().scopeId;
      if (activeTransition === 'refresh' && refreshRequest) await refreshRequest;
      if (sessionStore.getState().session && activeTransition === null && sessionStore.accessRemainingMs() < 30000)
        await refreshCredentials();
      if (sessionStore.getState().scopeId !== initialScope) throw new Error('Session changed');
      const token = sessionStore.getState().session?.accessToken;
      return token ? { Authorization: `Bearer ${token}` } : {};
    },
  });
  // Public auth has no bearer inherited from an existing staff session.
  const publicClient = createHttpClient({
    baseUrl: config.apiBaseUrl,
    fetcher: options.fetcher,
    onRequestStart: options.onRequestStart,
    getLanguage: options.getLanguage,
    telemetry: options.telemetry,
  });
  const dependencies = { client, sessionStore, queryClient };
  const errors: unknown[] = [];
  const reportError = (error: unknown) => {
    errors.push(error);
    if (errors.length > 20) errors.shift();
    options.onError?.(error);
  };
  const resources = createSessionResources(reportError);
  const recovery = createRecoverPassword({ client: publicClient, sessionStore });
  async function clearMemorySession() {
    sessionStore.getState().clear();
    await queryClient.cancelQueries();
    queryClient.clear();
  }
  async function beforeSessionEnds<T>(operation: () => Promise<T>): Promise<T> {
    await resources.cleanup();
    return operation();
  }
  const prepareSession =
    options.accommodationId === undefined
      ? undefined
      : async () => {
          const scope = String(sessionStore.getState().scopeId);
          const identity = await queryClient.fetchQuery(identityQueryOptions(client, scope));
          let accommodationId = identity.accommodationId ?? '';
          if (identity.type === 'OWNER') {
            const accommodations = await queryClient.fetchQuery(accommodationCollectionQueryOptions(client, scope));
            const owned = accommodations.filter((item) => item.ownerId === identity.id);
            const configured = options.accommodationId?.trim() ?? '';
            accommodationId =
              configured && owned.some((item) => item.id === configured)
                ? configured
                : owned.length === 1
                  ? owned[0]!.id
                  : '';
          }
          if (accommodationId) await queryClient.fetchQuery(myAccessQueryOptions(client, scope, accommodationId));
        };
  const signIn = createSignIn({ ...dependencies, client: publicClient, prepareSession });
  const signOut = createSignOut(dependencies);
  const refreshSession = createRefreshSession({ ...dependencies, client: publicClient });
  let externalCredentialsChanged = false;
  const rememberedSession = options.persistence
    ? createRememberSession({
        ...options.persistence,
        sessionStore,
        exchange: (token, signal) => requestSessionRefresh(publicClient, token, signal),
        adopt: async (install, sameSession) => {
          if (sameSession) {
            await queryClient.cancelQueries();
            await resources.rotate(async () => {
              install();
            });
            if (activeTransition === null) void queryClient.invalidateQueries();
            else externalCredentialsChanged = true;
          } else {
            await resources.cleanup();
            await queryClient.cancelQueries();
            queryClient.clear();
            install();
          }
        },
      })
    : null;
  let activeTransition: string | null = null;
  const transitionListeners = new Set<() => void>();
  let refreshRequest: ReturnType<typeof refreshSession.refresh> | null = null;

  // Login and duty are independent; serialize credential transitions and storage writes.
  // Serialize these actions at their app owner before any feature changes local/server state.
  function transition<T>(name: string, operation: () => Promise<T>): Promise<T> {
    if (activeTransition !== null) {
      return Promise.reject(new Error(`Authentication is busy (${activeTransition}); wait before ${name}`));
    }
    activeTransition = name;
    transitionListeners.forEach((listener) => listener());
    return Promise.resolve()
      .then(() => (rememberedSession ? rememberedSession.run(operation) : operation()))
      .finally(() => {
        activeTransition = null;
        transitionListeners.forEach((listener) => listener());
        if (externalCredentialsChanged) {
          externalCredentialsChanged = false;
          void queryClient.invalidateQueries();
        }
      });
  }

  function refreshCredentials(): ReturnType<typeof refreshSession.refresh> {
    if (refreshRequest) return refreshRequest;
    const request = transition('refresh', () => resources.rotate(refreshSession.refresh));
    refreshRequest = request;
    void request.then(
      () => {
        refreshRequest = null;
      },
      () => {
        refreshRequest = null;
      },
    );
    return request;
  }

  // Product callers use these composed actions, not independent raw feature factories.
  return {
    ...dependencies,
    onboardingStorage: options.persistence?.storage,
    onboardingEnvironment: config.apiBaseUrl,
    telemetry: options.telemetry,
    createScopedClient(
      scope: string,
      isActive: (method: string) => boolean = () => true,
      allowTransition: () => boolean = () => false,
    ) {
      return createHttpClient({
        baseUrl: config.apiBaseUrl,
        fetcher: options.fetcher,
        onRequestStart: options.onRequestStart,
        getLanguage: options.getLanguage,
        telemetry: options.telemetry,
        recoverCredentials,
        getHeaders: async (method) => {
          if (!allowTransition()) {
            if (activeTransition === 'refresh' && refreshRequest) await refreshRequest;
            if (
              activeTransition === null &&
              sessionStore.accessRemainingMs() < 30000 &&
              sessionStore.getState().session
            )
              await refreshCredentials();
          }
          const state = sessionStore.getState();
          if (
            (activeTransition !== null && !allowTransition()) ||
            !isActive(method) ||
            !state.session ||
            String(state.scopeId) !== scope
          )
            throw new Error('Session changed');
          return { Authorization: `Bearer ${state.session.accessToken}` };
        },
      });
    },
    async waitForCredentials(scope: string, signal: AbortSignal) {
      const pending = refreshRequest;
      if (pending)
        await new Promise<void>((resolve, reject) => {
          const abort = () => reject(new Error('Credential wait cancelled'));
          if (signal.aborted) {
            abort();
            return;
          }
          signal.addEventListener('abort', abort, { once: true });
          void pending.then(
            () => {
              signal.removeEventListener('abort', abort);
              resolve();
            },
            (error: unknown) => {
              signal.removeEventListener('abort', abort);
              reject(error);
            },
          );
        });
      if (signal.aborted || String(sessionStore.getState().scopeId) !== scope || !sessionStore.getState().session)
        throw new Error('Session changed');
    },
    recovery,
    errors,
    reportError,
    resources,
    rememberedSession,
    // Revocation callbacks run inside transition(); that outer operation persists removal.
    clearLocalSession: clearMemorySession,
    beforeSessionEnds,
    async beforeDutyEnds<T>(operation: () => Promise<T>): Promise<T> {
      await resources.cleanupDuty();
      return operation();
    },
    transition,
    subscribeTransition(listener: () => void) {
      transitionListeners.add(listener);
      return () => {
        transitionListeners.delete(listener);
      };
    },
    getTransition: () => activeTransition,
    get activeTransition() {
      return activeTransition;
    },
    get isTransitioning() {
      return activeTransition !== null;
    },
    getSessionScope: () => (sessionStore.getState().session ? String(sessionStore.getState().scopeId) : null),
    signIn: {
      ...signIn,
      requestEmailOtp: (input: Parameters<typeof signIn.requestEmailOtp>[0]) =>
        transition('request-email-otp', () => signIn.requestEmailOtp(input)),
      verifyEmailOtp: (code: string) =>
        transition('verify-email-otp', () => beforeSessionEnds(() => signIn.verifyEmailOtp(code))),
    },
    signOut: {
      async signOut() {
        if (sessionStore.getState().session && sessionStore.accessRemainingMs() < 30000 && activeTransition === null)
          await refreshCredentials().catch(() => undefined);
        return transition('sign-out', async () => {
          await rememberedSession?.forget();
          return beforeSessionEnds(signOut.signOut);
        });
      },
    },
    refreshSession: { refresh: refreshCredentials },
  };
}

export type AppRuntime = ReturnType<typeof createAppRuntime>;
