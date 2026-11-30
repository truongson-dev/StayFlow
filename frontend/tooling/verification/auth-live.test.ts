import { expect, it } from 'vitest';
import { createHttpClient, createQueryClient, unwrapApiResult } from '../../packages/shared/api/index';
import { createSessionStore, createSessionApi, identityQueryOptions } from '../../packages/entities/session/index';
import { myAccessQueryOptions } from '../../packages/entities/access/index';
import { createSignIn } from '../../packages/features/sign-in/index';
import { createRefreshSession } from '../../packages/features/refresh-session/index';
import { createSignOut } from '../../packages/features/sign-out/index';
import { createStaffApi } from '../../packages/entities/staff/index';
import { startWorkShiftMutationOptions } from '../../packages/features/start-work-shift/index';
import { stopWorkShiftMutationOptions } from '../../packages/features/stop-work-shift/index';
import { changePasswordMutationOptions } from '../../packages/features/change-password/index';
import { mutate, signInWithMailOtp, resetFixturePassword, fixturePassword } from './live-fixtures';

// Only use an explicitly provisioned disposable backend and its mail sink/database. No fake transport in these tests.
const baseUrl = process.env.FE_AUTH_TEST_URL;
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing live verification environment variable: ${name}`);
  return value;
}

function createRuntime() {
  const sessionStore = createSessionStore();
  const queryClient = createQueryClient();
  const client = createHttpClient({
    baseUrl: required('FE_AUTH_TEST_URL'),
    // The mail sink parser reads English OTP mail.
    getLanguage: () => 'en',
    getHeaders: (): NonNullable<RequestInit['headers']> => {
      const session = sessionStore.getState().session;
      return session ? { Authorization: `${session.tokenType} ${session.accessToken}` } : {};
    },
  });
  const dependencies = { client, sessionStore, queryClient };
  return {
    ...dependencies,
    signIn: createSignIn(dependencies),
    refresh: createRefreshSession(dependencies),
    signOut: createSignOut(dependencies),
  };
}

it.skipIf(!baseUrl)(
  'live owner: authenticate, query identity/access, rotate and revoke session',
  async () => {
    const runtime = createRuntime();
    try {
      const result = await signInWithMailOtp(runtime.signIn, {
        type: 'OWNER',
        email: required('FE_AUTH_OWNER_EMAIL'),
        password: required('FE_AUTH_OWNER_PASSWORD'),
      });
      // Owner is authenticated by the emailed code: no work shift.
      expect(result.status).toBe('AUTHENTICATED');
      expect(runtime.signIn.store.getState().status).toBe('authenticated');
      const scope = String(runtime.sessionStore.getState().scopeId);
      const identity = await runtime.queryClient.fetchQuery(identityQueryOptions(runtime.client, scope));
      expect(identity.type).toBe('OWNER');
      const access = await runtime.queryClient.fetchQuery(
        myAccessQueryOptions(runtime.client, scope, required('FE_AUTH_ACCOMMODATION_ID')),
      );
      expect(access.type).toBe('OWNER');
      expect(access.accommodationId).toBe(required('FE_AUTH_ACCOMMODATION_ID'));
      const before = runtime.sessionStore.getState().session?.accessToken;
      const refreshed = await runtime.refresh.refresh();
      expect(refreshed.status).toBe('AUTHENTICATED');
      // Compare booleans only: assertion diagnostics must never contain credentials/tokens.
      expect(refreshed.accessToken !== before).toBe(true);
      const revokedClient = createHttpClient({
        baseUrl: required('FE_AUTH_TEST_URL'),
        getHeaders: () => ({ Authorization: `${refreshed.tokenType} ${refreshed.accessToken}` }),
      });
      await runtime.signOut.signOut();
      expect(runtime.sessionStore.getState().session === null).toBe(true);
      const rejected = await createSessionApi(revokedClient).getIdentity();
      expect(rejected.ok).toBe(false);
      if (!rejected.ok) {
        expect(rejected.error.kind).toBe('http');
        if (rejected.error.kind === 'http') expect(rejected.error.status).toBe(401);
      }
    } finally {
      if (runtime.sessionStore.getState().session) await runtime.signOut.signOut();
      runtime.signIn.dispose();
      runtime.queryClient.clear();
    }
  },
  30_000,
);

it.skipIf(!baseUrl)(
  'live staff: login, start duty, logout without ending duty, login again and end duty without logout',
  async () => {
    const runtime = createRuntime();
    const input = {
      type: 'STAFF' as const,
      email: required('FE_AUTH_STAFF_EMAIL'),
      password: required('FE_AUTH_STAFF_PASSWORD'),
    };
    const accommodationId = required('FE_AUTH_ACCOMMODATION_ID');
    try {
      const result = await signInWithMailOtp(runtime.signIn, input);
      expect(result.status).toBe('AUTHENTICATED');
      const dependencies = () => ({
        ...runtime,
        sessionScope: String(runtime.sessionStore.getState().scopeId),
        accommodationId,
        getSessionScope: () =>
          runtime.sessionStore.getState().session ? String(runtime.sessionStore.getState().scopeId) : null,
        now: runtime.sessionStore.now,
      });
      const existing = unwrapApiResult(await createStaffApi(runtime.client).myWorkShift(accommodationId));
      const duty = await mutate(
        runtime.queryClient,
        startWorkShiftMutationOptions(dependencies()),
        existing.shift ? { resume: true } : { durationHours: 4 },
      );
      expect(duty.shift !== null).toBe(true);
      const shiftId = duty.shift?.id;
      const identity = unwrapApiResult(await createSessionApi(runtime.client).getIdentity());
      expect(identity.type).toBe('STAFF');
      expect(identity.accommodationId).toBe(accommodationId);
      const access = await runtime.queryClient.fetchQuery(
        myAccessQueryOptions(runtime.client, String(runtime.sessionStore.getState().scopeId), accommodationId),
      );
      expect(access.type).toBe('STAFF');
      await runtime.signOut.signOut();
      const again = await signInWithMailOtp(runtime.signIn, input);
      expect(again.status).toBe('AUTHENTICATED');
      const unchanged = unwrapApiResult(await createStaffApi(runtime.client).myWorkShift(accommodationId));
      expect(unchanged.shift?.id).toBe(shiftId);
      expect(unchanged.shift?.expectedEndAt).toBe(duty.shift?.expectedEndAt);
      await mutate(runtime.queryClient, stopWorkShiftMutationOptions(dependencies()), undefined);
      expect(runtime.sessionStore.getState().session !== null).toBe(true);
      expect(unwrapApiResult(await createStaffApi(runtime.client).myWorkShift(accommodationId)).shift).toBeNull();
      const refreshed = await runtime.refresh.refresh();
      expect(refreshed.status).toBe('AUTHENTICATED');
      await runtime.signOut.signOut();
      expect(runtime.sessionStore.getState().session === null).toBe(true);
    } finally {
      if (runtime.sessionStore.getState().session) await runtime.signOut.signOut();
      runtime.signIn.dispose();
      runtime.queryClient.clear();
    }
  },
  30_000,
);

/** A recovery names only the separate Admin entrance; every other account is recovered by its email alone. */
const recoveryOf = (account: { type: 'STAFF' | 'OWNER' | 'AGENCY' | 'ADMIN'; email: string }) =>
  account.type === 'ADMIN' ? { type: account.type, email: account.email } : { email: account.email };

// Every credential owner must accept the same policy across recovery, sign-in and authenticated changes.
it.skipIf(!baseUrl).each([
  { type: 'STAFF' as const, email: 'anh.dang@annhien.diid.vn' },
  { type: 'OWNER' as const, email: 'mai.tran@annhien.diid.vn' },
  { type: 'AGENCY' as const, email: 'lienhe@anviet.diid.vn' },
  { type: 'ADMIN' as const, email: 'duy.hoang@ops.diid.vn' },
])(
  'live $type: six-character recovery, login and password change preserve authentication',
  async (account) => {
    const app = createRuntime();
    try {
      await resetFixturePassword(recoveryOf(account), 'abc123');
      expect((await signInWithMailOtp(app.signIn, { ...account, password: 'abc123' })).status).toBe('AUTHENTICATED');
      const identity = unwrapApiResult(await createSessionApi(app.client).getIdentity());
      expect(identity.type).toBe(account.type);
      // Exercise the backend directly too: frontend validation alone must not establish the policy.
      for (const newPassword of ['ab123', 'abcdef', '123456']) {
        const invalid = await app.client.requestVoid('/api/authentication/password', {
          method: 'PUT',
          json: { currentPassword: 'abc123', newPassword },
        });
        expect(invalid.ok).toBe(false);
      }
      await mutate(app.queryClient, changePasswordMutationOptions(app.client), {
        currentPassword: 'abc123',
        newPassword: 'xyz789',
      });
      expect((await createSessionApi(app.client).getIdentity()).ok).toBe(false);
      app.sessionStore.getState().clear();
      await expect(app.signIn.requestEmailOtp({ ...account, password: 'abc123' })).rejects.toThrow();
      expect((await signInWithMailOtp(app.signIn, { ...account, password: 'xyz789' })).status).toBe('AUTHENTICATED');
      expect(unwrapApiResult(await createSessionApi(app.client).getIdentity()).type).toBe(account.type);
    } finally {
      await resetFixturePassword(recoveryOf(account), fixturePassword);
      app.signIn.dispose();
      app.queryClient.clear();
    }
  },
  60_000,
);
