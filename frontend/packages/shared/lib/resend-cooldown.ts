import { ApiRequestError } from '../api';
import type { Message } from '../i18n';
import { monotonicNow } from './elapsed-deadline';

/** The wait a code request was refused with (`429` + `Retry-After` or `params.retryAfterSeconds`), else null. */
export function retryAfterSeconds(failure: unknown, fallback = 60): number | null {
  const error = failure instanceof ApiRequestError ? failure.error : null;
  if (error?.kind !== 'http' || error.status !== 429) return null;
  const seconds = error.retryAfterSeconds ?? error.params?.retryAfterSeconds;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : fallback;
}

/**
 * The identity a code wait belongs to: its purpose plus what the server keys the wait by (account type and email,
 * or the protected resource). Emails compare as the server does, trimmed and case-insensitive.
 */
export function resendCooldownKey(purpose: string, ...identity: string[]): string {
  return [purpose, ...identity.map((part) => part.trim().toLowerCase())].join(':');
}

export interface ResendCooldown {
  /** Starts the local wait after a code was sent to `key`; nothing is shown until a press or a refusal. */
  start(key: string, seconds?: number): void;
  /** Takes over the server's wait from a refused request for `key` and shows it; false for any other failure. */
  fail(key: string, failure: unknown): boolean;
  /** A press during the wait for `key` shows the countdown instead of sending; true means do not send. */
  hold(key: string): boolean;
  /** Hides a shown wait once a code is being verified; the wait itself goes on, and the next press shows it again. */
  dismiss(): void;
  clear(): void;
  remaining(key: string): number;
  /** "Gửi lại sau {n} giây" while a shown wait for `key` lasts; null once it reaches 0. */
  message(key: string): Message | null;
}

/**
 * Words the OTP anti-spam wait. The server stays authoritative; this never locks a button, it only says when the
 * next code can be requested. A wait belongs to the identity and purpose it was issued for (`key`, from
 * `resendCooldownKey`): another key is never held. The clock defaults to the monotonic clock every
 * session store uses, read at call time.
 */
export function createResendCooldown(now: () => number = monotonicNow): ResendCooldown {
  let wait: { key: string; deadline: number; shown: boolean } | null = null;
  const remaining = (key: string) => (wait?.key === key ? Math.max(0, Math.ceil((wait.deadline - now()) / 1000)) : 0);
  const begin = (key: string, seconds: number, shown: boolean) => {
    wait = { key, deadline: now() + seconds * 1000, shown };
  };
  return {
    start(key, seconds = 60) {
      begin(key, seconds, false);
    },
    fail(key, failure) {
      const seconds = retryAfterSeconds(failure);
      if (seconds === null) return false;
      begin(key, seconds, true);
      return true;
    },
    hold(key) {
      if (!wait || remaining(key) === 0) return false;
      wait.shown = true;
      return true;
    },
    dismiss() {
      if (wait) wait.shown = false;
    },
    clear() {
      wait = null;
    },
    remaining,
    message(key) {
      const seconds = remaining(key);
      return seconds > 0 && wait?.shown ? { key: 'Gửi lại sau {0} giây', values: [seconds] } : null;
    },
  };
}
