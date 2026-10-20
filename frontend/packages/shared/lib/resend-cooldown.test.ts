import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../api';
import { createResendCooldown, resendCooldownKey, retryAfterSeconds } from './resend-cooldown';

const refused = (extra: { retryAfterSeconds?: number; params?: Record<string, number> } = {}) =>
  new ApiRequestError({ kind: 'http', status: 429, message: 'cooldown', code: 'OTP_COOLDOWN', ...extra });

describe('retryAfterSeconds', () => {
  it('reads the Retry-After header first, then the body param, else the default wait', () => {
    expect(retryAfterSeconds(refused({ retryAfterSeconds: 42, params: { retryAfterSeconds: 7 } }))).toBe(42);
    expect(retryAfterSeconds(refused({ params: { retryAfterSeconds: 7 } }))).toBe(7);
    expect(retryAfterSeconds(refused())).toBe(60);
  });

  it('ignores failures that are not a refused code request', () => {
    expect(retryAfterSeconds(new ApiRequestError({ kind: 'http', status: 401, message: 'no' }))).toBeNull();
    expect(retryAfterSeconds(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBeNull();
    expect(retryAfterSeconds(new Error('boom'))).toBeNull();
  });
});

describe('resendCooldownKey', () => {
  it('compares emails as the server does', () => {
    expect(resendCooldownKey('sign-in', 'OWNER', ' Owner@Example.Test ')).toBe('sign-in:owner:owner@example.test');
    expect(resendCooldownKey('sign-in', 'OWNER', 'a@x.test')).not.toBe(
      resendCooldownKey('sign-in', 'STAFF', 'a@x.test'),
    );
  });
});

describe('createResendCooldown', () => {
  const owner = resendCooldownKey('sign-in', 'OWNER', 'owner@example.test');
  const other = resendCooldownKey('sign-in', 'OWNER', 'other@example.test');

  it('counts the server wait down live and clears the message at zero', () => {
    let now = 1_000;
    const cooldown = createResendCooldown(() => now);
    expect(cooldown.fail(owner, refused({ retryAfterSeconds: 3 }))).toBe(true);
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [3] });
    now += 1_200;
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [2] });
    now += 1_800;
    expect(cooldown.remaining(owner)).toBe(0);
    expect(cooldown.message(owner)).toBeNull();
    // A later press is free: nothing holds it and nothing reappears.
    expect(cooldown.hold(owner)).toBe(false);
    expect(cooldown.message(owner)).toBeNull();
  });

  it('never locks: a press during the wait only shows the countdown and a sent code shows nothing', () => {
    let now = 0;
    const cooldown = createResendCooldown(() => now);
    cooldown.start(owner);
    expect(cooldown.remaining(owner)).toBe(60);
    expect(cooldown.message(owner)).toBeNull();
    now += 15_000;
    expect(cooldown.hold(owner)).toBe(true);
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [45] });
    cooldown.start(owner);
    expect(cooldown.message(owner)).toBeNull();
    cooldown.clear();
    expect(cooldown.hold(owner)).toBe(false);
  });

  it('takes a shown wait off screen once a code is verified, and the next press shows it again', () => {
    let now = 0;
    const cooldown = createResendCooldown(() => now);
    cooldown.start(owner);
    now += 20_000;
    cooldown.hold(owner);
    cooldown.dismiss();
    expect(cooldown.message(owner)).toBeNull();
    // The wait itself is unchanged: a resend is still held, and saying so shows it again.
    expect(cooldown.remaining(owner)).toBe(40);
    expect(cooldown.hold(owner)).toBe(true);
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [40] });
    cooldown.clear();
    cooldown.dismiss();
    expect(cooldown.hold(owner)).toBe(false);
  });

  it('holds only the identity the wait was issued for', () => {
    const cooldown = createResendCooldown(() => 0);
    cooldown.fail(owner, refused({ retryAfterSeconds: 30 }));
    expect(cooldown.hold(other)).toBe(false);
    expect(cooldown.remaining(other)).toBe(0);
    expect(cooldown.message(other)).toBeNull();
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [30] });
  });

  it('reads the wait without changing it', () => {
    let now = 0;
    const cooldown = createResendCooldown(() => now);
    cooldown.fail(owner, refused({ retryAfterSeconds: 1 }));
    now += 1_000;
    expect(cooldown.message(owner)).toBeNull();
    // Moving the clock back (a replayed render, a corrected test clock) shows the same wait again.
    now = 0;
    expect(cooldown.message(owner)).toEqual({ key: 'Gửi lại sau {0} giây', values: [1] });
  });

  it('runs on the monotonic clock unless one is given', () => {
    const spy = vi.spyOn(performance, 'now').mockReturnValue(0);
    try {
      const cooldown = createResendCooldown();
      cooldown.start(owner, 2);
      spy.mockReturnValue(1_500);
      expect(cooldown.remaining(owner)).toBe(1);
      spy.mockReturnValue(2_000);
      expect(cooldown.remaining(owner)).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('leaves other failures to the caller', () => {
    const cooldown = createResendCooldown(() => 0);
    expect(cooldown.fail(owner, new ApiRequestError({ kind: 'http', status: 401, message: 'no' }))).toBe(false);
    expect(cooldown.remaining(owner)).toBe(0);
  });
});
