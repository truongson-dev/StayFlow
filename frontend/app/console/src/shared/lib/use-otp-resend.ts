import { useEffect, useState } from 'react';
import { createResendCooldown } from '@repo/shared/lib';

/**
 * Presentation timer shared by OTP forms; the server remains authoritative for cooldown.
 * The wait never locks a button: a press during it (`hold`) or a refusal (`syncFailure`) shows `message` instead.
 * A wait belongs to the identity it was issued for (`resendCooldownKey`); `key` is the identity the form shows now.
 */
export function useOtpResend(key: string) {
  const [cooldown] = useState(() => createResendCooldown());
  const [, setTick] = useState(0);
  const render = () => setTick((tick) => tick + 1);
  const remaining = cooldown.remaining(key);
  useEffect(() => {
    if (remaining === 0) return;
    const timer = setTimeout(render, 1000);
    return () => clearTimeout(timer);
  });
  function start(issued: string, seconds = 60) {
    cooldown.start(issued, seconds);
    render();
  }
  /** True when the failure was a refused code request; its countdown replaces the error copy. */
  function syncFailure(issued: string, failure: unknown) {
    const refused = cooldown.fail(issued, failure);
    if (refused) render();
    return refused;
  }
  function hold(issued: string) {
    const held = cooldown.hold(issued);
    if (held) render();
    return held;
  }
  /** A code being verified takes the wait message (and its toast) off screen; the wait itself goes on. */
  function dismiss() {
    cooldown.dismiss();
    render();
  }
  return {
    remaining,
    message: cooldown.message(key),
    start,
    syncFailure,
    hold,
    dismiss,
    reset: () => {
      cooldown.clear();
      render();
    },
  };
}
