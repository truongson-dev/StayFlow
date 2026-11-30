import { describeError } from '../../shared/lib';
import { emailOtpCodeSchema, requestEmailOtpSchema, SignInSupersededError } from '@repo/features/sign-in';
import {
  requestPasswordResetSchema,
  resetPasswordSchema,
  RecoverySupersededError,
} from '@repo/features/recover-password';
import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { createResendCooldown, resendCooldownKey } from '@repo/shared/lib';
import type { AuthFields, AuthStep, AuthenticationView } from '../../pages/authentication';
import type { RememberedEmailPort } from '../../shared/platform';
import type { AppRuntime } from '../providers/runtime';

const emptyFields = (): AuthFields => ({
  email: '',
  password: '',
  recoveryEmail: '',
  code: '',
  newPassword: '',
  confirmation: '',
});

const noRememberedEmail: RememberedEmailPort = { get: async () => '', set: async () => undefined };

/** App-owned coordination of sibling headless features. Pages receive only view state/actions. */
export function createAuthenticationController(
  runtime: AppRuntime,
  clock = runtime.sessionStore.now,
  remembered = noRememberedEmail,
) {
  let state = {
    step: 'sign-in' as AuthStep,
    fields: emptyFields(),
    rememberEmail: false,
    busy: false,
    // Source copy is kept as a Message; the page translates it so a language switch applies.
    error: null as Message | null,
    notice: null as Message | null,
  };
  // The OTP wait never locks a button; a press or a refused request shows its live countdown instead.
  const wait = createResendCooldown(clock);
  let releaseSession = () => {};
  let generation = 0;
  let keptEmail = '';
  let disposed = false;
  const listeners = new Set<() => void>();
  // Owner and Staff prove the password and emailed code; duty is handled after login. The email alone names the
  // identity: the server picks the one hotel role this app can enter, and a recovery serves every role of the email.
  const credentials = () => ({ email: state.fields.email.trim(), password: state.fields.password });
  const recoveryInput = () => ({ email: state.fields.recoveryEmail.trim() });
  /** A wait belongs to the identity its code went to; recovery and sign-in, or another email, never hold each other. */
  const waitKey = () =>
    state.step === 'forgot-password' || state.step === 'verify-recovery' || state.step === 'new-password'
      ? resendCooldownKey('password-reset', 'HOTEL', state.fields.recoveryEmail)
      : resendCooldownKey('sign-in', 'HOTEL', state.fields.email);
  function snapshot(): AuthenticationView {
    const { step, fields } = state;
    const passwordValid = resetPasswordSchema.shape.password.safeParse(fields.newPassword).success;
    const passwordMatches = Boolean(fields.confirmation) && fields.newPassword === fields.confirmation;
    const resendSeconds = wait.remaining(waitKey());
    const submittable =
      step === 'sign-in'
        ? requestEmailOtpSchema.safeParse(credentials()).success
        : step === 'forgot-password'
          ? requestPasswordResetSchema.safeParse(recoveryInput()).success
          : step === 'new-password'
            ? passwordValid && passwordMatches && emailOtpCodeSchema.safeParse(fields.code).success
            : emailOtpCodeSchema.safeParse(fields.code).success;
    const verifying = runtime.signIn.store.getState().status === 'verifying-otp';
    const error = wait.message(waitKey()) ?? state.error;
    return {
      ...state,
      error,
      notice: state.notice,
      verifying,
      resendSeconds,
      submittable,
      passwordValid,
      passwordMatches,
    };
  }
  let view = snapshot();
  function emit() {
    if (disposed) return;
    view = snapshot();
    listeners.forEach((fn) => fn());
  }
  // The sign-in feature owns whether its code is being checked; the view follows it.
  let stopSignIn = runtime.signIn.store.subscribe(emit);
  function keepEmail(email: string) {
    if (email === keptEmail) return;
    keptEmail = email;
    remembered.set(email).catch(() => {
      if (disposed) return;
      state = { ...state, notice: { key: 'Không thể lưu tùy chọn trên thiết bị này.' } };
      emit();
    });
  }
  function cooldown(seconds = 60) {
    // Fields are frozen while a request is in flight, so this is the identity the code just went to.
    wait.start(waitKey(), seconds);
  }
  /** A code request during the wait shows the countdown instead of sending. */
  function held() {
    if (!wait.hold(waitKey())) return false;
    state = { ...state, error: null, notice: null };
    emit();
    return true;
  }
  function reset() {
    generation++;
    runtime.signIn.reset();
    runtime.recovery.reset();
    wait.clear();
    state = {
      ...state,
      step: 'sign-in',
      fields: { ...emptyFields(), email: state.fields.recoveryEmail || state.fields.email },
      error: null,
      notice: null,
    };
  }
  async function run(operation: () => Promise<void>, resending = false) {
    if (state.busy || disposed) return;
    state = { ...state, busy: true, error: null, notice: null };
    emit();
    const version = generation;
    const issued = waitKey();
    try {
      await operation();
    } catch (cause) {
      if (
        version !== generation ||
        disposed ||
        cause instanceof SignInSupersededError ||
        cause instanceof RecoverySupersededError
      )
        return;
      const error = cause instanceof ApiRequestError ? cause.error : null;
      let message: Message | null = describeError(cause);
      if (wait.fail(issued, cause)) {
        message = null;
      } else if (error?.kind === 'network') {
        message = { key: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.' };
      } else if (error?.kind === 'http' && apiErrorCode(cause) === 'INVALID_PASSWORD') {
        message = { key: 'Mật khẩu mới phải có từ 6 đến 128 ký tự, có chữ và số.' };
      } else if (error?.kind === 'http' && apiErrorCode(cause) === 'INVALID_INPUT') {
        message = { key: 'Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường.' };
      } else if (error?.kind === 'http' && error.status >= 500) {
        message = { key: 'Hệ thống tạm thời không khả dụng. Vui lòng thử lại sau.' };
      } else if (error?.kind === 'http' && [400, 401].includes(error.status)) {
        message =
          state.step === 'sign-in' || (resending && state.step === 'verify-login')
            ? { key: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.' }
            : state.step === 'forgot-password'
              ? { key: 'Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường.' }
              : { key: 'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng thử lại hoặc yêu cầu mã mới.' };
        if (state.step === 'new-password')
          state = { ...state, step: 'verify-recovery', fields: { ...state.fields, newPassword: '', confirmation: '' } };
      }
      if (state.step === 'verify-login' && !runtime.signIn.store.getState().challengeId)
        state = { ...state, step: 'sign-in' };
      if (
        (state.step === 'verify-recovery' || state.step === 'new-password') &&
        !runtime.recovery.store.getState().challengeId
      )
        state = { ...state, step: 'forgot-password' };
      state = { ...state, error: message };
    } finally {
      if (version === generation && !disposed) {
        state = { ...state, busy: false };
        emit();
      }
    }
  }
  return {
    connect() {
      if (disposed) {
        state = { ...state, step: 'sign-in', busy: false, error: null, notice: null };
        stopSignIn = runtime.signIn.store.subscribe(emit);
      }
      disposed = false;
      releaseSession();
      // Signing in or out ends every wait: a used code lets the next sign-in get a new one at once.
      releaseSession = runtime.sessionStore.subscribe((next, previous) => {
        if (next.scopeId !== previous.scopeId) wait.clear();
      });
      emit();
      remembered.get().then(
        (email) => {
          keptEmail = email;
          if (disposed || !email) return;
          // A typed email wins over the kept one; the choice itself is still shown as kept.
          const fill = state.step === 'sign-in' && !state.fields.email;
          state = { ...state, rememberEmail: true, fields: fill ? { ...state.fields, email } : state.fields };
          emit();
        },
        () => undefined,
      );
    },
    getSnapshot: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    tick() {
      if (view.resendSeconds) emit();
    },
    rememberEmail(value: boolean) {
      if (state.busy || disposed) return;
      state = { ...state, rememberEmail: value };
      if (!value) keepEmail('');
      emit();
    },
    field(key: keyof AuthFields, value: string) {
      if (state.busy || disposed) return;
      state = { ...state, fields: { ...state.fields, [key]: value }, error: null };
      emit();
    },
    forgot() {
      if (state.busy || disposed) return;
      runtime.signIn.reset();
      wait.clear();
      state = {
        ...state,
        step: 'forgot-password',
        error: null,
        notice: null,
        fields: { ...emptyFields(), email: state.fields.email, recoveryEmail: state.fields.email },
      };
      emit();
    },
    back() {
      if (state.busy || disposed) return Promise.resolve();
      if (state.step === 'verified' && runtime.sessionStore.getState().session)
        return run(async () => {
          await runtime.signOut.signOut();
          state = {
            ...state,
            step: 'sign-in',
            fields: { ...emptyFields(), email: state.rememberEmail ? keptEmail : '' },
          };
        });
      if (state.step === 'new-password')
        state = {
          ...state,
          step: 'verify-recovery',
          fields: { ...state.fields, newPassword: '', confirmation: '' },
          error: null,
        };
      else reset();
      emit();
      return Promise.resolve();
    },
    submit() {
      if (!view.submittable || state.busy || disposed) return Promise.resolve();
      if ((state.step === 'sign-in' || state.step === 'forgot-password') && held()) return Promise.resolve();
      // There is no standalone recovery-OTP endpoint. Server verifies code with the new password.
      if (state.step === 'verify-recovery') {
        state = { ...state, step: 'new-password', error: null };
        emit();
        return Promise.resolve();
      }
      // A code being verified takes an earlier wait message off screen; the wait itself goes on.
      if (state.step === 'verify-login' || state.step === 'new-password') wait.dismiss();
      return run(async () => {
        const step = state.step;
        if (step === 'sign-in') {
          const email = state.fields.email.trim();
          await runtime.signIn.requestEmailOtp(credentials());
          if (disposed) return;
          keepEmail(state.rememberEmail ? email : '');
          cooldown();
          state = { ...state, step: 'verify-login', fields: { ...state.fields, code: '' } };
        } else if (step === 'verify-login') {
          await runtime.signIn.verifyEmailOtp(state.fields.code);
          if (disposed) return;
          state = { ...state, step: 'verified', fields: emptyFields() };
        } else if (step === 'forgot-password') {
          await runtime.recovery.requestReset(recoveryInput());
          if (disposed) return;
          cooldown();
          state = {
            ...state,
            step: 'verify-recovery',
            fields: { ...state.fields, code: '', newPassword: '', confirmation: '' },
          };
        } else if (step === 'new-password') {
          await runtime.recovery.resetPassword({ code: state.fields.code, password: state.fields.newPassword });
          if (disposed) return;
          state = {
            ...state,
            step: 'password-updated',
            fields: { ...emptyFields(), email: state.fields.recoveryEmail },
          };
        }
      });
    },
    resend() {
      if (state.busy || !['verify-login', 'verify-recovery'].includes(state.step) || held()) return Promise.resolve();
      return run(async () => {
        if (state.step === 'verify-login') await runtime.signIn.requestEmailOtp(credentials());
        else await runtime.recovery.requestReset(recoveryInput());
        if (disposed) return;
        cooldown();
        state = {
          ...state,
          fields: { ...state.fields, code: '' },
          notice: { key: 'Đã yêu cầu mã mới. Vui lòng kiểm tra email.' },
        };
      }, true);
    },
    dispose() {
      disposed = true;
      stopSignIn();
      releaseSession();
      releaseSession = () => {};
      generation++;
      runtime.signIn.reset();
      runtime.recovery.reset();
      state = { ...state, fields: emptyFields() };
      listeners.clear();
    },
  };
}
