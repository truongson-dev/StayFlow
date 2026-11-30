import type * as ReactModule from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ session: null as object | null, scopeId: 1, transition: null as string | null }));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useSyncExternalStore: (_subscribe: () => () => void, snapshot: () => unknown) => snapshot(),
}));
vi.mock('../providers', () => ({
  useAppRuntime: () => ({
    sessionStore: {
      subscribe: () => () => undefined,
      getState: () => ({ session: app.session, scopeId: app.scopeId }),
    },
    subscribeTransition: () => () => undefined,
    getTransition: () => app.transition,
  }),
}));
vi.mock('./authentication-app', () => ({ AuthenticationApp: 'AuthenticationApp' }));
vi.mock('./workspace-app', () => ({ WorkspaceApp: 'WorkspaceApp' }));

import { MobileApp } from './mobile-app';

beforeEach(() => {
  app.session = null;
  app.scopeId = 1;
  app.transition = null;
});

it('keeps verification visible after session establishment until workspace preparation finishes', () => {
  app.session = {};
  app.transition = 'verify-email-otp';

  expect(MobileApp({ children: 'login' }).type).toBe('AuthenticationApp');

  app.transition = null;
  expect(MobileApp({ children: 'login' }).type).toBe('WorkspaceApp');
});

it('shows authentication without a session', () => {
  expect(MobileApp({ children: 'login' }).type).toBe('AuthenticationApp');
});
