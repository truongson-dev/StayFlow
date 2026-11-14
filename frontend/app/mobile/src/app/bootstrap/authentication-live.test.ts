import { expect, it, vi } from 'vitest';
import { myAccessQueryOptions } from '@repo/entities/access';
import { identityQueryOptions } from '@repo/entities/session';
import { createAppRuntime } from '../providers/runtime';
import { createAuthenticationController } from './authentication-controller';
import {
  accommodationId,
  fixturePassword,
  clearMail,
  mailCode,
  required,
  resetFixturePassword,
} from '../../../../../tooling/verification/live-fixtures';

// This headless authentication flow does not render the native keyboard hook.
vi.mock('../../shared/lib/keyboard', () => ({ useKeyboardVisible: () => false }));
vi.mock('../../shared/lib/app-state', () => ({
  isAppInBackground: vi.fn(),
  subscribeAppForeground: vi.fn(),
  useAppForeground: vi.fn(),
}));

it.skipIf(!process.env.FE_HEADLESS_LIVE_URL)(
  'rejects a real invalid password without advancing to OTP or authenticating the mobile runtime',
  async () => {
    const statuses: number[] = [];
    const runtime = createAppRuntime(
      { apiBaseUrl: required('FE_HEADLESS_LIVE_URL') },
      {
        getLanguage: () => 'vi',
        fetcher: async (input, init) => {
          const response = await fetch(input, init);
          statuses.push(response.status);
          return response;
        },
      },
    );
    const controller = createAuthenticationController(runtime);
    try {
      controller.field('email', 'yen.nguyen@annhien.diid.vn');
      controller.field('password', 'Incorrect-password-2026!');
      await controller.submit();
      expect(statuses).toEqual([401]);
      expect(controller.getSnapshot()).toMatchObject({
        step: 'sign-in',
        busy: false,
        error: { key: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.' },
      });
      expect(runtime.signIn.store.getState().challengeId).toBeNull();
      expect(runtime.sessionStore.getState().session).toBeNull();
    } finally {
      controller.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.queryClient.clear();
    }
  },
  30_000,
);

it.skipIf(!process.env.FE_HEADLESS_LIVE_URL).each([
  { role: 'STAFF', email: 'thu.tran@songhan.diid.vn' },
  { role: 'OWNER', email: 'tung.nguyen@songhan.diid.vn' },
])(
  'unified hotel login $role: real OTP, recovery and changed password',
  async ({ role, email }) => {
    const runtime = createAppRuntime({ apiBaseUrl: required('FE_HEADLESS_LIVE_URL') }, { getLanguage: () => 'en' });
    const controller = createAuthenticationController(runtime);
    try {
      await clearMail();
      controller.field('email', email);
      controller.field('password', fixturePassword);
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verify-login');
      controller.field('code', await mailCode(email));
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verified');
      const scope = runtime.getSessionScope()!;
      const identity = await runtime.queryClient.fetchQuery(
        identityQueryOptions(runtime.createScopedClient(scope), scope),
      );
      expect(identity.type).toBe(role);
      const client = runtime.createScopedClient(scope);
      const access = await runtime.queryClient.fetchQuery(myAccessQueryOptions(client, scope, accommodationId));
      expect(access.type).toBe(role);
      if (role === 'OWNER') {
        expect(identity.id).toBe('dev-owner-a');
        expect(access.permissionCodes).toContain('staff.account.read');
        await expect(
          runtime.queryClient.fetchQuery(myAccessQueryOptions(client, scope, 'dev-hotel-b')),
        ).rejects.toThrow();
      }
      expect(runtime.sessionStore.getState().session).not.toHaveProperty('workShift');
      expect(runtime.sessionStore.getState().session).not.toBeNull();
      await runtime.signOut.signOut();
      await controller.back();
      await clearMail();
      controller.forgot();
      controller.field('recoveryEmail', email);
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verify-recovery');
      controller.field('code', await mailCode(email));
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('new-password');
      const newPassword = 'abc123';
      controller.field('newPassword', newPassword);
      controller.field('confirmation', newPassword);
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('password-updated');
      await controller.back();
      await clearMail();
      controller.field('email', email);
      controller.field('password', newPassword);
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verify-login');
      controller.field('code', await mailCode(email));
      await controller.submit();
      expect(controller.getSnapshot().step).toBe('verified');
      expect(runtime.sessionStore.getState().session !== null).toBe(true);
    } finally {
      await resetFixturePassword({ email }, fixturePassword);
      controller.dispose();
      runtime.signIn.dispose();
      runtime.recovery.dispose();
      runtime.queryClient.clear();
    }
  },
  30_000,
);
