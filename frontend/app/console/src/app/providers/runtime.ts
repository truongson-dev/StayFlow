import { createRequestActivity } from '@repo/shared/api';
import { createAppUpdateMonitor } from '@repo/features/monitor-app-update';
import { createConsoleUpdatePort } from './app-update-port';
import { clientBuild, clientBasePath, routerPathname } from '../config/client-release';
import { createEventStreamClient, createHttpClient, createQueryClient, type HttpClientOptions } from '@repo/shared/api';
import type { CoordinatedStoragePort } from '@repo/shared/platform';
import { createSessionStore } from '@repo/entities/session';
import { createSignIn, verifyEmailOtpSignIn, type RequestEmailOtpInput } from '@repo/features/sign-in';
import { createCredentialRecovery, createRefreshSession, requestSessionRefresh } from '@repo/features/refresh-session';
import { createSignOut } from '@repo/features/sign-out';
import { createProcessStepClient, type ProcessStepClient } from '@repo/features/record-process-step';
import { createRecoverPassword } from '@repo/features/recover-password';
import { resetPasswordByLink, type ResetPasswordByLinkInput } from '@repo/features/reset-owner-password';
import { createRememberSession, sessionStorageKey } from '@repo/features/remember-session';
import { consoleI18n, consoleNamespace } from '@/shared/i18n';
import { getLocale } from '@/shared/platform';
import { loadWorkspace } from './load-workspace';

export function createConsoleRuntime(
  baseUrl: string,
  options: Pick<HttpClientOptions, 'fetcher' | 'telemetry'> & { storage: CoordinatedStoragePort },
) {
  const activity = createRequestActivity();
  const sessionStore = createSessionStore();
  const queryClient = createQueryClient();
  const publicClient = createHttpClient({
    baseUrl,
    fetcher: options.fetcher,
    onRequestStart: activity.start,
    getLanguage: getLocale,
    telemetry: options.telemetry,
  });
  const deps = { client: publicClient, sessionStore, queryClient };
  // The code step stays busy until the first Workspace screen, on the route being opened, can paint from cache.
  const signIn = createSignIn({
    ...deps,
    prepareSession: ({ type }) =>
      loadWorkspace(
        {
          queryClient,
          client,
          sessionScope: String(sessionStore.getState().scopeId),
          now: sessionStore.now,
          pathname: routerPathname(window.location.pathname),
          search: new URLSearchParams(window.location.search),
        },
        type,
      ),
  });
  const refresh = createRefreshSession({ ...deps });
  const signOut = createSignOut(deps);
  const recovery = createRecoverPassword(deps);
  let rememberEnabled = true;
  const remembered = createRememberSession({
    storage: options.storage,
    key: sessionStorageKey(baseUrl, 'console'),
    sessionStore,
    exchange: (token, signal) => requestSessionRefresh(publicClient, token, signal),
    adopt: async (install, sameSession) => {
      await queryClient.cancelQueries();
      if (!sameSession) queryClient.clear();
      install();
      if (sameSession) void queryClient.invalidateQueries();
    },
  });
  let refreshing: ReturnType<typeof refresh.refresh> | null = null;
  function refreshCredentials() {
    if (refreshing) return refreshing;
    const request = rememberEnabled ? remembered.run(() => refresh.refresh()) : refresh.refresh();
    refreshing = request;
    void request.then(
      () => {
        refreshing = null;
      },
      () => {
        refreshing = null;
      },
    );
    return request;
  }
  /** A 401 on an authenticated request renews credentials through the same coalesced refresh, then resends once. */
  const recoverCredentials = createCredentialRecovery({ sessionStore, refresh: refreshCredentials });
  const getHeaders = async () => {
    const initialScope = sessionStore.getState().scopeId;
    if (sessionStore.getState().session && sessionStore.accessRemainingMs() < 30000) await refreshCredentials();
    if (sessionStore.getState().scopeId !== initialScope) throw new Error('Session changed');
    const token = sessionStore.getState().session?.accessToken;
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  };
  const client = createHttpClient({
    baseUrl,
    fetcher: options.fetcher,
    onRequestStart: activity.start,
    getHeaders,
    getLanguage: getLocale,
    recoverCredentials,
    telemetry: options.telemetry,
  });
  /** Reconnects read fresh credentials through the same coalesced refresh as requests. */
  const streamClient = createEventStreamClient({
    baseUrl,
    fetcher: options.fetcher,
    getHeaders,
    recoverCredentials,
    telemetry: options.telemetry,
  });
  const getScope = () => (sessionStore.getState().session ? String(sessionStore.getState().scopeId) : null);
  /**
   * The BPMN step client of the session in `scope`, shared by every screen that reports its moments; the journal of the
   * steps still waiting for the network lives in this browser's storage. Another scope gets a fresh client.
   */
  let steps: { scope: string; client: ProcessStepClient; stop: () => void } | null = null;
  function processSteps(scope: string) {
    if (steps?.scope === scope) return steps.client;
    steps?.stop();
    const stepClient = createProcessStepClient({ client, storage: options.storage, scope });
    const online = () => void stepClient.flush();
    window.addEventListener('online', online);
    void stepClient.flush();
    steps = {
      scope,
      client: stepClient,
      stop: () => {
        window.removeEventListener('online', online);
        stepClient.dispose();
      },
    };
    return stepClient;
  }
  let signingIn = false;
  /** Remember choice is made when authentication starts and kept for its OTP and shift steps. */
  async function chooseRemember() {
    // Human login persists until explicit logout; this choice never expires login.
    remembered.connect();
    rememberEnabled = true;
  }
  async function authenticate<T>(operation: () => Promise<T>) {
    if (signingIn) throw new Error('Authentication is busy');
    signingIn = true;
    try {
      return await (rememberEnabled ? remembered.run(operation) : operation());
    } finally {
      signingIn = false;
    }
  }
  const updates = createAppUpdateMonitor(
    createConsoleUpdatePort(
      clientBuild,
      clientBasePath,
      () => signingIn || refreshing !== null || activity.busy() || queryClient.isMutating() > 0,
      () =>
        window.confirm(
          consoleI18n.t('Đã lưu dữ liệu đang nhập? Tải lại sẽ đóng biểu mẫu hiện tại.', { ns: consoleNamespace }),
        ),
    ),
  );
  return {
    onboardingStorage: options.storage,
    onboardingEnvironment: baseUrl,
    updates,
    resetPasswordByLink: (input: ResetPasswordByLinkInput) => resetPasswordByLink(publicClient, input),
    client,
    streamClient,
    queryClient,
    sessionStore,
    getScope,
    processSteps,
    recovery,
    remembered,
    connect: () => remembered.connect(),
    /**
     * Owner, Agency, Admin and Staff prove the password, then the emailed code (the same workflow as Extension);
     * only Staff continue with a work shift.
     */
    signIn: {
      resolveAccounts: signIn.resolveConsoleAccounts,
      store: signIn.store,
      async requestOtp(input: RequestEmailOtpInput) {
        if (signingIn) throw new Error('Authentication is busy');
        signingIn = true;
        try {
          await chooseRemember();
        } finally {
          signingIn = false;
        }
        return authenticate(() => signIn.requestEmailOtp(input));
      },
      verify: (code: string) => authenticate(() => verifyEmailOtpSignIn(signIn, code)),
      reset: () => signIn.reset(),
    },
    async signOut() {
      if (sessionStore.getState().session && sessionStore.accessRemainingMs() < 30000)
        await refreshCredentials().catch(() => undefined);
      if (refreshing) await refreshing.catch(() => undefined);
      try {
        if (rememberEnabled)
          await remembered.run(async () => {
            await remembered.forget();
            await signOut.signOut();
          });
        else await signOut.signOut();
      } finally {
        rememberEnabled = true;
        remembered.connect();
      }
    },
    dispose: () => {
      steps?.stop();
      steps = null;
      remembered.disconnect();
      recovery.dispose();
      signIn.dispose();
      void queryClient.cancelQueries();
      queryClient.clear();
    },
  };
}
export type ConsoleRuntime = ReturnType<typeof createConsoleRuntime>;
