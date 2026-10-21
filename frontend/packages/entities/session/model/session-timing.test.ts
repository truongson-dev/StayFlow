import { afterEach, expect, it, vi } from 'vitest';
import { createSessionStore } from './store';
const session = {
  status: 'AUTHENTICATED' as const,
  accessToken: 'access',
  refreshToken: 'refresh',
  tokenType: 'Bearer',
  serverTime: '2026-09-10T12:00:00Z',
  expiresAt: '2026-09-10T12:15:00Z',
};
afterEach(() => vi.useRealTimers());

it.each([-12, 12])('ignores %i-hour wall-clock offsets and subsequent jumps while elapsed time advances', (hours) => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(session.serverTime) + hours * 3600_000);
  let elapsed = 1000;
  const store = createSessionStore(() => elapsed);
  store.getState().establish(session, 'human', elapsed);
  expect(store.accessRemainingMs()).toBe(900_000);
  vi.setSystemTime(Date.parse(session.serverTime) - hours * 3600_000);
  expect(store.accessRemainingMs()).toBe(900_000);
  elapsed += 840_000;
  expect(store.accessRemainingMs()).toBe(60_000);
  elapsed += 60_000;
  expect(store.accessRemainingMs()).toBe(0);
});

it('subtracts request latency and rotates timing without replacing scope; clear removes all timing', () => {
  let elapsed = 10_000;
  const store = createSessionStore(() => elapsed);
  store.getState().establish(session, 'human', 0);
  expect(store.accessRemainingMs()).toBe(890_000);
  const scope = store.getState().scopeId;
  const revision = store.getState().revision;
  elapsed = 900_000;
  const requestStarted = elapsed;
  elapsed += 5000;
  expect(
    store
      .getState()
      .rotate(
        revision,
        { ...session, serverTime: '2026-09-10T12:15:00Z', expiresAt: '2026-09-10T12:30:00Z' },
        requestStarted,
      ),
  ).toBe(true);
  expect(store.accessRemainingMs()).toBe(895_000);
  expect(store.getState().scopeId).toBe(scope);
  store.getState().clear();
  expect(store.getState().timing).toBeNull();
  expect(store.accessRemainingMs()).toBe(0);
  expect(store.getState().rotate(revision, session, 0)).toBe(false);
});

it('treats deadlines passed during response latency or device sleep as expired without extending them', () => {
  let elapsed = 901_000;
  const store = createSessionStore(() => elapsed);
  store.getState().establish(session, 'human', 0);
  expect(store.accessRemainingMs()).toBe(0);
  elapsed = 400 * 24 * 3600_000;
  expect(store.getState().session?.refreshToken).toBe(session.refreshToken);
  expect(store.accessRemainingMs()).toBe(0);
});
it('does not create grace time when serverTime already exceeds expiry', () => {
  const store = createSessionStore(() => 1000);
  store.getState().establish({ ...session, serverTime: '2026-09-10T17:00:00Z' }, 'human', 0);
  expect(store.accessRemainingMs()).toBe(0);
});
