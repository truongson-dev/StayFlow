import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { identityQueryOptions } from '@repo/entities/session';
import { myAccessQueryOptions, subscriptionGate } from '@repo/entities/access';
import {
  emailOtpCodeSchema,
  requestEmailOtpSchema,
  SignInSupersededError,
  verifyEmailOtpSignIn,
} from '@repo/features/sign-in';
import {
  requestPasswordResetSchema,
  resetPasswordSchema,
  RecoverySupersededError,
} from '@repo/features/recover-password';
import { readRememberedSignInEmail, saveRememberedSignInEmail, setUiLanguage } from '@/shared/platform';
import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import type { Message } from '@repo/shared/i18n';
import { SubscriptionGateDialog } from '@di/ui';
import { ownerSubscriptionUrl } from '@repo/entities/access';
import { openConsolePage } from '@/shared/platform';
import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import { createResendCooldown, resendCooldownKey } from '@repo/shared/lib';
import { AuthenticationPage, type AuthFields, type AuthStep } from '@/pages/authentication';
import { useAppRuntime } from '../providers';
import { SessionBoundary } from './session-boundary';
import { OperationsApp } from './operations-app';
import { sessionProblem } from './session-problem';
import { useAppUpdateSurfaces } from './use-app-update-surfaces';

import { accommodationConfig as hotel, appConfig } from '../config';
const emptyFields: AuthFields = {
  email: '',
  password: '',
  recoveryEmail: '',
  code: '',
  newPassword: '',
  confirmation: '',
  rememberEmail: false,
};
export function AuthenticationApp() {
  const runtime = useAppRuntime();
  const updates = useAppUpdateSurfaces();
  const [fields, setFields] = useState<AuthFields>(emptyFields);
  // The remembered email fills the field once it is read, unless the person already started typing.
  useEffect(() => {
    let current = true;
    void readRememberedSignInEmail().then((email) => {
      if (current && email) {
        setFields((value) => (value.email ? value : { ...value, email, rememberEmail: true }));
      }
    });
    return () => {
      current = false;
    };
  }, []);
  // `stayflow:language` is the only language preference; the remembered email is kept apart in browser storage.
  const locale = useUiLanguage();
  const [screen, setScreen] = useState<AuthStep>('sign-in');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const generation = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  // The OTP wait never locks a button; a press or a refused request shows its live countdown instead.
  const [wait] = useState(() => createResendCooldown(() => runtime.sessionStore.now()));
  const [, setTick] = useState(0);
  const refresh = () => setTick((tick) => tick + 1);
  const sessionState = useSyncExternalStore(runtime.sessionStore.subscribe, runtime.sessionStore.getState);
  const signInState = useSyncExternalStore(runtime.signIn.store.subscribe, runtime.signIn.store.getState);
  const scope = String(sessionState.scopeId);
  useEffect(() => {
    if (sessionState.session) {
      wait.clear();
      setNotice(null);
      setError(null);
    }
  }, [sessionState.session]);
  const client = useMemo(() => runtime.createScopedClient(scope), [runtime, scope]);
  const identity = useQuery({
    ...identityQueryOptions(client, scope),
    enabled: Boolean(sessionState.session) && !busy,
  });
  const accommodationId =
    identity.data?.type === 'STAFF'
      ? (identity.data.accommodationId ?? '')
      : identity.data?.type === 'OWNER'
        ? hotel.id
        : '';
  const access = useQuery({
    ...myAccessQueryOptions(client, scope, accommodationId),
    enabled: Boolean(sessionState.session) && !busy && Boolean(accommodationId) && identity.isSuccess,
  });
  const gate = subscriptionGate(identity.data?.type, access.data, 'EXTENSION');
  const gateSignOut = useMutation({ mutationFn: runtime.signOut.signOut, retry: false, gcTime: 0 });
  const choosePlan = useMutation({
    mutationFn: () => openConsolePage(ownerSubscriptionUrl(appConfig.consoleUrl, accommodationId)),
    retry: false,
    gcTime: 0,
  });
  const openConsole = useMutation({ mutationFn: () => openConsolePage(appConfig.consoleUrl), retry: false, gcTime: 0 });
  // A verified code keeps its busy step until the account and its rights are cached.
  const step: AuthStep = sessionState.session && signInState.status !== 'verifying-otp' ? 'session' : screen;
  // A wait belongs to the identity its code went to; recovery and sign-in, or another email, never hold each other.
  const recovering = step === 'forgot-password' || step === 'verify-recovery' || step === 'new-password';
  const waitKey = recovering
    ? resendCooldownKey('password-reset', 'HOTEL', fields.recoveryEmail)
    : resendCooldownKey('sign-in', 'HOTEL', fields.email);
  const resendSeconds = wait.remaining(waitKey);
  const waitMessage = wait.message(waitKey);
  useEffect(() => {
    if (!resendSeconds) return;
    const timer = window.setTimeout(refresh, 1000);
    return () => window.clearTimeout(timer);
  });
  useEffect(
    () => () => {
      generation.current++;
      runtime.signIn.reset();
      runtime.recovery.reset();
    },
    [runtime],
  );
  // Owner and Staff both prove the password, then the emailed code; duty starts separately after login. The email
  // alone names the identity: the server picks the one hotel role this app can enter, and a recovery serves every role.
  const credentials = { email: fields.email.trim(), password: fields.password };
  const recoveryInput = { email: fields.recoveryEmail.trim() };
  const passwordLongEnough = resetPasswordSchema.shape.password.safeParse(fields.newPassword).success;
  const passwordMatches = Boolean(fields.confirmation) && fields.newPassword === fields.confirmation;
  // The page shows the problems on press; this guard only stops a request the API would refuse.
  const valid =
    step === 'sign-in'
      ? requestEmailOtpSchema.safeParse(credentials).success
      : step === 'forgot-password'
        ? requestPasswordResetSchema.safeParse(recoveryInput).success
        : step === 'new-password'
          ? passwordLongEnough && passwordMatches
          : emailOtpCodeSchema.safeParse(fields.code).success;
  function savePreferences(nextLocale = locale, email = fields.rememberEmail ? fields.email.trim() : '') {
    const failed = () => setNotice({ key: 'Không thể lưu tùy chọn trên thiết bị này.' });
    void saveRememberedSignInEmail(email).catch(failed);
    try {
      setUiLanguage(nextLocale);
    } catch {
      failed();
    }
  }
  function cooldown(seconds = 60) {
    wait.start(waitKey, seconds);
    refresh();
  }
  /** A code request during the wait shows the countdown instead of sending. */
  function held() {
    if (!wait.hold(waitKey)) return false;
    setError(null);
    setNotice(null);
    refresh();
    return true;
  }
  function goLogin() {
    if (lock.current) return;
    generation.current++;
    runtime.signIn.reset();
    runtime.recovery.reset();
    setFields((f) => ({ ...emptyFields, email: f.recoveryEmail || f.email, rememberEmail: f.rememberEmail }));
    setScreen('sign-in');
    setError(null);
    setNotice(null);
    setDiscardOpen(false);
    wait.clear();
  }
  function forgotPassword() {
    if (lock.current) return;
    runtime.signIn.reset();
    setFields((f) => ({ ...f, recoveryEmail: f.email, password: '', code: '' }));
    setScreen('forgot-password');
    setError(null);
  }
  function goRecovery() {
    if (lock.current) return;
    generation.current++;
    runtime.recovery.reset();
    setFields((f) => ({ ...f, code: '', newPassword: '', confirmation: '' }));
    setScreen('forgot-password');
    setError(null);
    setNotice(null);
    setDiscardOpen(false);
  }
  async function run(operation: () => Promise<void>, resending = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    const version = generation.current;
    try {
      await operation();
    } catch (cause) {
      if (
        version !== generation.current ||
        cause instanceof SignInSupersededError ||
        cause instanceof RecoverySupersededError
      )
        return;
      const failure = cause instanceof ApiRequestError ? cause.error : null;
      if (wait.fail(waitKey, cause)) {
        refresh();
      } else if (failure?.kind === 'http' && apiErrorCode(cause) === 'INVALID_PASSWORD') {
        setError('Mật khẩu mới phải có từ 6 đến 128 ký tự, có chữ và số.');
      } else if (failure?.kind === 'http' && apiErrorCode(cause) === 'INVALID_INPUT') {
        setError('Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường.');
      } else if (failure?.kind === 'http' && failure.status >= 500) {
        setError('Hệ thống tạm thời không khả dụng. Vui lòng thử lại sau.');
      } else if (failure?.kind === 'http' && (failure.status === 400 || failure.status === 401)) {
        setError(
          step === 'sign-in' || (resending && step === 'verify-login')
            ? 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.'
            : step === 'forgot-password'
              ? 'Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường.'
              : 'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng thử lại hoặc yêu cầu mã mới.',
        );
        if (step === 'new-password') setScreen('verify-recovery');
      } else if (failure?.kind === 'validation')
        setError('Phản hồi máy chủ không tương thích với ứng dụng. Vui lòng liên hệ quản trị viên.');
      else if (failure?.kind === 'network')
        setError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.');
      else setError('Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.');
      if (step === 'verify-login' && !runtime.signIn.store.getState().challengeId) setScreen('sign-in');
      if ((step === 'verify-recovery' || step === 'new-password') && !runtime.recovery.store.getState().challengeId)
        setScreen('forgot-password');
    } finally {
      if (version === generation.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  function submit() {
    if (!valid || busy || ((step === 'sign-in' || step === 'forgot-password') && held())) return;
    if (step === 'verify-recovery') {
      setError(null);
      setScreen('new-password');
      return;
    }
    // A code being verified takes an earlier wait message off screen; the wait itself goes on.
    if (step === 'verify-login' || step === 'new-password') wait.dismiss();
    void run(async () => {
      if (step === 'sign-in') {
        await runtime.signIn.requestEmailOtp(credentials);
        savePreferences();
        setFields((f) => ({ ...f, code: '' }));
        cooldown();
        setScreen('verify-login');
      } else if (step === 'verify-login') {
        await verifyEmailOtpSignIn(runtime.signIn, fields.code);
        setFields((f) => ({ ...f, password: '', code: '' }));
        setScreen('sign-in');
      } else if (step === 'forgot-password') {
        await runtime.recovery.requestReset(recoveryInput);
        setFields((f) => ({ ...f, code: '', newPassword: '', confirmation: '' }));
        cooldown();
        setScreen('verify-recovery');
      } else if (step === 'new-password') {
        await runtime.recovery.resetPassword({ code: fields.code, password: fields.newPassword });
        setFields((f) => ({ ...f, password: '', code: '', newPassword: '', confirmation: '' }));
        setScreen('password-updated');
      }
    });
  }
  function resend() {
    if (busy || held()) return;
    void run(async () => {
      if (step === 'verify-login') await runtime.signIn.requestEmailOtp(credentials);
      else await runtime.recovery.requestReset(recoveryInput);
      setFields((f) => ({ ...f, code: '' }));
      cooldown();
      setNotice({ key: 'Đã yêu cầu mã mới. Vui lòng kiểm tra email.' });
    }, true);
  }
  function back() {
    if (busy) return;
    if (step === 'new-password' && (fields.newPassword || fields.confirmation)) {
      setDiscardOpen(true);
      return;
    }
    if (step === 'new-password' || step === 'verify-recovery') {
      goRecovery();
      return;
    }
    goLogin();
  }
  // Sign-in warms this cache inside its credential transition; operations mount only once that transition is over.
  // A failed re-read of the rights keeps the last ones: only a session that never had them reports the failure.
  if (sessionState.session && !busy && identity.data && access.data && !identity.isError) {
    return (
      <SessionBoundary key={scope} session={sessionState.session}>
        {gate ? (
          <SubscriptionGateDialog
            title={translateUi(gate.title)}
            body={translateUi(gate.body)}
            chooseLabel={translateUi('Chọn gói')}
            signOutLabel={translateUi('Đăng xuất')}
            busy={gateSignOut.isPending || choosePlan.isPending}
            onChoose={gate.canChoosePlan ? () => choosePlan.mutate() : undefined}
            onSignOut={() => gateSignOut.mutate()}
            error={
              gateSignOut.isError || choosePlan.isError
                ? translateUi('Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.')
                : undefined
            }
            errorEvent={gateSignOut.error ?? choosePlan.error}
          />
        ) : (
          <OperationsApp accommodationId={accommodationId} identity={identity.data} access={access.data} />
        )}
      </SessionBoundary>
    );
  }
  const accessFailure = access.error instanceof ApiRequestError ? access.error.error : null;
  const problem = sessionProblem({
    identityType: identity.data?.type,
    accommodationId,
    accessStatus: accessFailure?.kind === 'http' ? accessFailure.status : undefined,
  });
  return (
    <>
      <AuthenticationPage
        updateFooter={updates.footer}
        step={step}
        locale={locale}
        // R5-31 #12: no hotel is known before sign-in, so the header says who the app is for, not "StayFlow" twice.
        hotel={{ id: accommodationId, name: '' }}
        fields={fields}
        busy={busy}
        verifying={signInState.status === 'verifying-otp'}
        error={waitMessage ? translateMessage(waitMessage) : error}
        notice={notice}
        helpOpen={helpOpen}
        languageOpen={languageOpen}
        discardOpen={discardOpen}
        resendSeconds={resendSeconds}
        otpLength={6}
        passwordLongEnough={passwordLongEnough}
        passwordMatches={passwordMatches}
        session={
          sessionState.session
            ? {
                identity: identity.data,
                access: access.data,
                loading:
                  !identity.isError &&
                  !access.isError &&
                  (identity.isPending || (Boolean(accommodationId) && access.isPending)),
                failed: (identity.isSuccess && !accommodationId) || identity.isError || access.isError,
                message: problem.message,
              }
            : null
        }
        onField={(key, value) => {
          setFields((f) => ({ ...f, [key]: value }));
          setError(null);
          if (key === 'rememberEmail' && !value) savePreferences(locale, '');
        }}
        onDismissError={() => setError(null)}
        onSubmit={submit}
        onBack={back}
        onForgotPassword={forgotPassword}
        onResend={resend}
        onChangeEmail={() => {
          if (busy) return;
          if (step === 'verify-login') goLogin();
          else goRecovery();
        }}
        onReturnLogin={goLogin}
        onHelp={() => setHelpOpen((v) => !v)}
        onLanguageMenu={() => setLanguageOpen((v) => !v)}
        onLocale={(value) => {
          savePreferences(value);
          setLanguageOpen(false);
        }}
        onDiscard={goRecovery}
        onKeepEditing={() => setDiscardOpen(false)}
        onSignOut={() => {
          void run(async () => {
            await runtime.signOut.signOut();
            runtime.signIn.reset();
            setScreen('sign-in');
          });
        }}
        onRetrySession={() => {
          void identity.refetch();
          void access.refetch();
        }}
        onOpenConsole={problem.console ? () => openConsole.mutate() : undefined}
      />
      {updates.guide}
    </>
  );
}
