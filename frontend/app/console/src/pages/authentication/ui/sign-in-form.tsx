import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ToastNotice,
  ArrowLeft,
  ArrowRight,
  Building2,
  Button,
  Input,
  InputOTP,
  Label,
  PasswordInput,
  Text,
  VerifyCodeButton,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import {
  type ConsoleCredentials,
  type ConsoleAccountType,
  type ConsoleRole,
  type RequestEmailOtpInput,
  type SignIn,
  signInCodeFieldErrors,
  signInFieldErrors,
  signInFieldOrder,
} from '@repo/features/sign-in';
import { apiErrorCode } from '@repo/shared/api';
import { resendCooldownKey, translateFieldErrors } from '@repo/shared/lib';
import type { Message } from '@/shared/i18n';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useOtpResend } from '@/shared/lib';
import styles from './authentication.module.css';
import { RolePickerDialog } from './role-picker-dialog';

/** App-composed authentication: the shared password + email OTP workflow of the sign-in feature for every account type. */
export type SignInFlow = {
  store: SignIn['store'];
  resolveAccounts: (input: ConsoleCredentials) => Promise<ConsoleRole[]>;
  requestOtp: (input: RequestEmailOtpInput) => Promise<unknown>;
  verify: (code: string) => Promise<unknown>;
  reset: () => void;
};

type SignInText = { role?: string; title: string; subtitle: string; placeholder: string };

export function SignInForm({
  type,
  text,
  flow,
  onForgot,
}: {
  type: 'CONSOLE' | 'ADMIN';
  /** Source copy of the current account type; translated at render. */
  text: SignInText;
  flow: SignInFlow;
  onForgot: () => void;
}) {
  const { t, message } = useConsoleText();
  const state = useSyncExternalStore(flow.store.subscribe, flow.store.getState, flow.store.getState);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [roles, setRoles] = useState<ConsoleRole[]>([]);
  const [selectedType, setSelectedType] = useState<ConsoleAccountType | null>(null);
  const [error, setError] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  // The wait shown is the one for the role the code goes to; another email or role is never held.
  const waitFor = (accountType: string) => resendCooldownKey('sign-in', accountType, email);
  const resend = useOtpResend(waitFor(selectedType ?? type));
  const { remaining } = resend;
  const shownError = resend.message ?? error;
  const pending = useRef(false);
  const shownType = useRef(type);
  useEffect(() => () => flow.reset(), [flow]);
  /** The form stays mounted across Console/Admin entrances; credentials, code and errors reset before paint. */
  useLayoutEffect(() => {
    if (shownType.current === type) return;
    shownType.current = type;
    flow.reset();
    setEmail('');
    setPassword('');
    setCode('');
    setError(null);
    setRoles([]);
    setSelectedType(null);
    resend.reset();
  }, [type, flow]);
  const step = state.status === 'otp-required' || state.status === 'verifying-otp' ? 'code' : 'credentials';
  async function run(operation: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (failure) {
      setError(
        step === 'credentials' && apiErrorCode(failure) === 'AUTHENTICATION_FAILED'
          ? { key: 'Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra và thử lại.' }
          : requestError(failure, { verification: true }),
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const credentials = { email: email.trim(), password };
  const labels: Record<ConsoleAccountType, string> = {
    OWNER: 'Chủ khách sạn',
    AGENCY: 'Đại lý',
    STAFF: 'Nhân viên',
  };
  async function issue(accountType: ConsoleAccountType | 'ADMIN') {
    const issued = waitFor(accountType);
    try {
      await flow.requestOtp({ ...credentials, type: accountType });
    } catch (failure) {
      // A refused code request shows its live countdown instead of an error.
      if (resend.syncFailure(issued, failure)) return;
      throw failure;
    }
    setCode('');
    resend.start(issued);
  }
  const requestCode = () =>
    run(async () => {
      if (resend.hold(waitFor(selectedType ?? type))) return;
      if (type !== 'CONSOLE') return issue(type);
      if (step === 'code' && selectedType) return issue(selectedType);
      const available = await flow.resolveAccounts(credentials);
      const [only] = available;
      // One role needs no choice; several are chosen in the dialog, and the code goes only to the chosen one.
      if (available.length > 1) {
        setSelectedType(null);
        setRoles(available);
        return;
      }
      if (!only) throw new Error('No account choice');
      setSelectedType(only.type);
      await issue(only.type);
    });
  function choose(accountType: ConsoleAccountType) {
    if (!roles.some((role) => role.type === accountType)) return;
    void run(async () => {
      setRoles([]);
      setSelectedType(accountType);
      await issue(accountType);
    });
  }
  /** The dialog's own way out: nothing was sent, so the credentials stay as typed for another try. */
  function dismissRoles() {
    if (pending.current) return;
    setRoles([]);
    setSelectedType(null);
    flow.reset();
  }
  const focusEmail = useRef(false);
  /** The email belongs to somebody else: start over from an empty form with focus on the email. */
  function switchEmail() {
    if (pending.current) return;
    focusEmail.current = true;
    flow.reset();
    setEmail('');
    setPassword('');
    setError(null);
    setRoles([]);
    setSelectedType(null);
    resend.reset();
  }
  // The dialog gives focus back to the button that opened it when it closes; the effect runs after that.
  useEffect(() => {
    if (roles.length > 0 || !focusEmail.current) return;
    focusEmail.current = false;
    globalThis.document?.getElementById('console-email')?.focus();
  }, [roles]);
  function back() {
    if (busy) return;
    flow.reset();
    setCode('');
    setPassword('');
    setError(null);
    setRoles([]);
    setSelectedType(null);
    resend.reset();
  }
  const credentialsForm = useForm({
    errors: translateFieldErrors(signInFieldErrors(credentials, type), message),
    order: signInFieldOrder,
    busy,
  });
  const codeForm = useForm({
    errors: translateFieldErrors(signInCodeFieldErrors(code), message),
    order: ['code'],
    busy,
  });
  // The controls keep their own layout and DOM ids; a press with problems focuses the first invalid one.
  useEffect(() => {
    const focus = (id: string) => () => globalThis.document?.getElementById(id)?.focus();
    const handles = [
      credentialsForm.scope.register('email', { focus: focus('console-email') }),
      credentialsForm.scope.register('password', { focus: focus('console-password') }),
      codeForm.scope.register('code', { focus: focus('console-code') }),
    ];
    return () => handles.forEach((remove) => remove());
  }, [credentialsForm.scope, codeForm.scope]);
  const emailError = credentialsForm.error('email');
  const passwordError = credentialsForm.error('password');
  const codeError = codeForm.error('code');
  const submit = () => {
    if (step === 'credentials') {
      credentialsForm.submit(() => void requestCode());
    } else
      codeForm.submit(
        () =>
          void run(() => {
            resend.dismiss();
            return flow.verify(code);
          }),
      );
  };
  return (
    <form
      className={styles.form}
      aria-label={t('Đăng nhập Console')}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (roles.length > 1) return;
        submit();
      }}
    >
      <YStack gap={18}>
        <YStack gap={10}>
          {text.role && (
            <XStack alignItems="center" gap={10}>
              <Building2 size={22} color="$primary" />
              <Text fontSize={13} fontWeight="600">
                {t(text.role)}
              </Text>
            </XStack>
          )}
          <Text role="heading" aria-level={1} margin={0} fontSize={27} lineHeight={32} fontWeight="700">
            {t(text.title)}
          </Text>
          <Text muted fontSize={14} lineHeight={21}>
            {step === 'credentials' ? t(text.subtitle) : t('Nhập mã 6 chữ số gửi tới email của bạn.')}
          </Text>
        </YStack>
        {step === 'credentials' && (
          <YStack gap={14}>
            <YStack gap={6}>
              <Label htmlFor="console-email" fontSize={13} fontWeight="500">
                {t('Email')}
              </Label>
              <Input
                appearance="desktop"
                id="console-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t(text.placeholder)}
                value={email}
                onChangeText={setEmail}
                disabled={busy}
                required
                aria-invalid={!!emailError}
                aria-describedby={emailError ? 'console-email-error' : undefined}
                height={46}
                fontSize={14}
                backgroundColor="$surface"
                borderColor="$borderColor"
              />
              {emailError && (
                <Text id="console-email-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                  {emailError}
                </Text>
              )}
            </YStack>
            <YStack gap={6}>
              <Label htmlFor="console-password" fontSize={13} fontWeight="500">
                {t('Mật khẩu')}
              </Label>
              <div>
                <PasswordInput
                  appearance="desktop"
                  startAdornment={null}
                  key={type}
                  id="console-password"
                  name="password"
                  aria-label={t('Mật khẩu')}
                  placeholder={t('Nhập mật khẩu')}
                  autoComplete="current-password"
                  value={password}
                  onChangeText={setPassword}
                  disabled={busy}
                  required
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? 'console-password-error' : undefined}
                  height={44}
                  fontSize={14}
                  containerProps={{ minHeight: 46, backgroundColor: '$surface' }}
                  showPasswordLabel={t('Hiện mật khẩu')}
                  hidePasswordLabel={t('Ẩn mật khẩu')}
                />
              </div>
              {passwordError && (
                <Text id="console-password-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                  {passwordError}
                </Text>
              )}
            </YStack>
            <XStack justifyContent="flex-end" alignItems="center">
              <Button type="button" intent="link" disabled={busy} onPress={onForgot}>
                {t('Quên mật khẩu?')}
              </Button>
            </XStack>
          </YStack>
        )}
        {step === 'code' && (
          <YStack gap={12}>
            {type === 'CONSOLE' && selectedType && (
              <Text muted>{t('Đăng nhập với tài khoản: {0}', t(labels[selectedType]))}</Text>
            )}
            <Label htmlFor="console-code">{t('Mã xác minh')}</Label>
            <InputOTP
              id="console-code"
              aria-label={t('Mã xác minh')}
              length={6}
              value={code}
              onChangeText={setCode}
              disabled={busy}
              required
              aria-invalid={!!codeError}
              aria-describedby={codeError ? 'console-code-error' : undefined}
            />
            {codeError && (
              <Text id="console-code-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                {codeError}
              </Text>
            )}
            <Button type="button" intent="ghost" disabled={busy} onPress={() => void requestCode()}>
              {remaining > 0 ? t('Gửi lại mã sau {0}s', remaining) : t('Gửi lại mã')}
            </Button>
          </YStack>
        )}
        {shownError && <ToastNotice tone="error">{message(shownError)}</ToastNotice>}
        <VerifyCodeButton type="submit" verifying={state.status === 'verifying-otp'} disabled={busy}>
          {busy
            ? t('Đang xử lý…')
            : step === 'credentials'
              ? t(type === 'CONSOLE' ? 'Tiếp tục' : 'Gửi mã xác minh')
              : t('Đăng nhập')}
          {!busy && <ArrowRight size={16} color="$primaryForeground" />}
        </VerifyCodeButton>
        {step !== 'credentials' && (
          <Button type="button" intent="ghost" disabled={busy} onPress={back}>
            <ArrowLeft size={16} color="$actionTextThemed" /> {t('Quay lại đăng nhập')}
          </Button>
        )}
      </YStack>
      {roles.length > 1 && (
        <RolePickerDialog
          roles={roles}
          busy={busy}
          onChoose={choose}
          onClose={dismissRoles}
          onOtherEmail={switchEmail}
        />
      )}
    </form>
  );
}
