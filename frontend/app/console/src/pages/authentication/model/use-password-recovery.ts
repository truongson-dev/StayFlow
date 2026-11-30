import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RecoverPassword } from '@repo/features/recover-password';
import { apiErrorCode } from '@repo/shared/api';
import type { Message } from '@/shared/i18n';
import { resendCooldownKey } from '@repo/shared/lib';
import { requestError, useOtpResend } from '@/shared/lib';

/**
 * The two screens after a code was sent. The code is checked only when it travels with the new password, so the
 * first screen (`code`) takes it and the second (`password`) sends it; they never share a form.
 */
export type RecoveryStep = 'code' | 'password';

/**
 * The Console recovery asks for the email alone: one email is one login identity, so the new password serves every
 * role of it. Only the separate Admin recovery names itself. `entrance` keeps the two waits apart.
 */
export function usePasswordRecovery(recovery: RecoverPassword, entrance: 'CONSOLE' | 'ADMIN') {
  const state = useSyncExternalStore(recovery.store.subscribe, recovery.store.getState, recovery.store.getState);
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<RecoveryStep>('code');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<Message | null>(null);
  // The server refused the code that was sent: wrong, expired or already used. It belongs to the code field.
  const [codeRefused, setCodeRefused] = useState(false);
  const waitKey = resendCooldownKey('password-reset', entrance, email);
  const resend = useOtpResend(waitKey);
  const { remaining } = resend;
  const pending = useRef(false);
  useEffect(() => () => recovery.reset(), [recovery]);
  const busy = state.status === 'requesting' || state.status === 'resetting';
  async function request() {
    if (pending.current) return;
    setError(null);
    // A press during the wait shows the countdown instead of sending another code.
    if (resend.hold(waitKey)) return;
    pending.current = true;
    try {
      await recovery.requestReset({ ...(entrance === 'ADMIN' ? { type: entrance } : {}), email: email.trim() });
      setStep('code');
      setCode('');
      setPassword('');
      setConfirmation('');
      setCodeRefused(false);
      resend.start(waitKey);
    } catch (failure) {
      if (!resend.syncFailure(waitKey, failure)) setError(requestError(failure));
    } finally {
      pending.current = false;
    }
  }
  /** The code has six digits (the form checks); the server still decides when it comes back with the password. */
  function continueWithCode() {
    setError(null);
    setCodeRefused(false);
    setStep('password');
  }
  /** Back to the code screen with nothing typed: the password must not outlive the screen that took it. */
  function backToCode() {
    if (pending.current) return;
    setError(null);
    setCodeRefused(false);
    setCode('');
    setPassword('');
    setConfirmation('');
    setStep('code');
  }
  async function reset() {
    if (pending.current) return;
    pending.current = true;
    setError(null);
    // The code is verified with the new password; an earlier wait message is no longer about this step.
    resend.dismiss();
    try {
      await recovery.resetPassword({ code, password });
      setCode('');
      setPassword('');
      setConfirmation('');
    } catch (failure) {
      if (resend.syncFailure(waitKey, failure)) return;
      if (apiErrorCode(failure) === 'AUTHENTICATION_FAILED') {
        // Nothing else can be wrong with a refused code: back to the screen that took it, to type or request again.
        setCodeRefused(true);
        setPassword('');
        setConfirmation('');
        setStep('code');
      } else setError(requestError(failure));
    } finally {
      pending.current = false;
    }
  }
  return {
    status: state.status,
    step,
    email,
    setEmail,
    code,
    setCode,
    codeRefused,
    password,
    setPassword,
    confirmation,
    setConfirmation,
    error: resend.message ?? error,
    remaining,
    busy,
    request,
    continueWithCode,
    backToCode,
    reset,
  };
}
