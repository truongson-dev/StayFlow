import { afterEach, expect, it, vi } from 'vitest';
import { guestPushPreferenceScope, hasGuestPushDecision, rememberGuestPushDecision } from './guest-push-preference';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('defers only this stay for 24 hours and stores technical digests without raw identities', () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-14T00:00:00Z'));
  const scope = 'a'.repeat(64);
  rememberGuestPushDecision(scope);
  expect(hasGuestPushDecision(scope)).toBe(true);
  expect(hasGuestPushDecision('b'.repeat(64))).toBe(false);
  vi.advanceTimersByTime(24 * 60 * 60 * 1000 - 1);
  expect(hasGuestPushDecision(scope)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(hasGuestPushDecision(scope)).toBe(false);
  expect(JSON.parse(values.get('stayflow:push-prompt-decisions')!)).toEqual([
    { scope, until: Date.parse('2026-10-15T00:00:00Z') },
  ]);
});

it('keeps the same opaque digest across reload-style reads and separates stays', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  const first = await guestPushPreferenceScope('hotel-private', 'stay-private');
  expect(await guestPushPreferenceScope('hotel-private', 'stay-private')).toBe(first);
  expect(await guestPushPreferenceScope('hotel-private', 'other-stay')).not.toBe(first);
  rememberGuestPushDecision(first);
  const stored = JSON.stringify([...values]);
  expect(stored).not.toContain('hotel-private');
  expect(stored).not.toContain('stay-private');
});
