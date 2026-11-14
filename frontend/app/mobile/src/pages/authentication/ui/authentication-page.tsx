import { FieldGroup, FormScope, LoginPanel, LoginVerificationPanel, useForm } from '../../../shared/mobile-ui';
import {
  hotelRecoveryFieldErrors,
  hotelRecoveryFieldOrder,
  type HotelRecoveryField,
} from '@repo/features/recover-password';
import { signInCodeFieldErrors, signInFieldErrors } from '@repo/features/sign-in';
import { translateFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { AuthShell } from '../../../widgets/auth-shell';
import {
  ToastNotice,
  Button,
  CheckCircle,
  Circle,
  Info,
  InputField,
  Input,
  InputOTP,
  Label,
  PasswordInput,
  Spinner,
  Stack,
  SvgAsset,
  Text,
  XStack,
  authVerificationAsset,
  authRecoveryKeyAsset,
  authRecoveryMailAsset,
  authNewPasswordAsset,
  authPasswordSuccessAsset,
} from '../../../shared/mobile-ui';
import { dismissKeyboard, markText, useMobileText } from '../../../shared/lib';
import type { AuthFields, AuthenticationView } from '../model/authentication.types';

export interface AuthenticationPageProps extends AuthenticationView {
  onField: (key: keyof AuthFields, value: string) => void;
  onRememberEmail: (value: boolean) => void;
  onSubmit: () => void;
  onBack: () => void;
  onForgotPassword: () => void;
  onResend: () => void;
  /** "Phiên bản X · Kiểm tra cập nhật" under the sign-in form. */
  updateFooter?: ReactNode;
}
const copy = {
  'sign-in': [markText('Con người tạo nên những kỳ nghỉ tuyệt vời'), markText('Chào mừng trở lại')],
  'verify-login': [markText('An toàn hơn, cùng nhau tốt hơn'), markText('Xác minh đăng nhập')],
  'forgot-password': [markText('Chúng tôi luôn ở đây để hỗ trợ bạn'), markText('Quên mật khẩu?')],
  'verify-recovery': [markText('Khôi phục mật khẩu để tiếp tục đồng hành'), markText('Xác minh khôi phục')],
  'new-password': [markText('Bảo mật hôm nay, an tâm ngày mai'), markText('Đặt mật khẩu mới')],
  'password-updated': [markText('Bảo mật hôm nay, an tâm ngày mai'), markText('Đã cập nhật mật khẩu')],
  verified: [markText('An toàn hơn, cùng nhau tốt hơn'), markText('Đã xác minh thông tin đăng nhập')],
} as const;
type RecoveryStep = Parameters<typeof hotelRecoveryFieldErrors>[0];
const loginFieldOrder = ['email', 'password', 'code'] as const;
type LoginField = (typeof loginFieldOrder)[number];
const recoverySteps: readonly string[] = [
  'forgot-password',
  'verify-recovery',
  'new-password',
] satisfies RecoveryStep[];

/** A recovery input whose refused value shows under it; a failed submit focuses the input and opens the keyboard. */
function RecoveryField({
  name,
  label,
  children,
}: {
  name: HotelRecoveryField;
  label: string;
  children: (ref: RefObject<ComponentRef<typeof PasswordInput> | null>) => ReactNode;
}) {
  const ref = useRef<ComponentRef<typeof PasswordInput>>(null);
  return (
    <FieldGroup name={name} label={label} control={ref}>
      {children(ref)}
    </FieldGroup>
  );
}

function RecoveryPage(p: AuthenticationPageProps) {
  const { step, fields, busy } = p;
  const { t, message } = useMobileText();
  const welcome = step === 'sign-in';
  const otp = step === 'verify-login' || step === 'verify-recovery';
  const done = step === 'password-updated' || step === 'verified';
  const asset =
    step === 'verify-login' || step === 'verified'
      ? authVerificationAsset
      : step === 'forgot-password'
        ? authRecoveryKeyAsset
        : step === 'verify-recovery'
          ? authRecoveryMailAsset
          : step === 'password-updated'
            ? authPasswordSuccessAsset
            : authNewPasswordAsset;
  const field = (key: keyof AuthFields) => (value: string) => p.onField(key, value);
  const [helpOpen, setHelpOpen] = useState(false);
  const codeInput = useRef<ComponentRef<typeof Input>>(null);
  const password = useRef<ComponentRef<typeof PasswordInput>>(null);
  const recovery = recoverySteps.includes(step);
  const form = useForm({
    errors: recovery ? translateFieldErrors(hotelRecoveryFieldErrors(step as RecoveryStep, fields), message) : {},
    order: hotelRecoveryFieldOrder,
    busy,
  });
  const { reset } = form;
  // Each step starts clean: its problems show only after its own submit press.
  useEffect(reset, [step, reset]);
  const submit = () => (recovery ? form.submit(p.onSubmit) : p.onSubmit());

  return (
    <AuthShell
      welcome={welcome}
      busy={busy}
      helpOpen={helpOpen}
      onHelp={setHelpOpen}
      onBack={p.onBack}
      update={p.updateFooter}
    >
      {!welcome && (
        <Stack
          width={76}
          height={76}
          borderRadius={40}
          backgroundColor="$subtle"
          alignSelf="center"
          alignItems="center"
          justifyContent="center"
        >
          <SvgAsset asset={asset} width={64} height={64} />
        </Stack>
      )}
      <FormScope form={form}>
        <Stack paddingHorizontal={0} paddingTop={24} paddingBottom={8} gap={20} flexGrow={1}>
          <Stack gap={6}>
            <Text role="heading" fontSize={24} lineHeight={30} fontWeight="600" textAlign={welcome ? 'left' : 'center'}>
              {welcome ? t('Đăng nhập') : t(copy[step][1])}
            </Text>
            <Text
              variant={welcome ? 'subtitle' : undefined}
              color={welcome ? undefined : '$muted'}
              textAlign={welcome ? 'left' : 'center'}
            >
              {welcome
                ? t('Đăng nhập để tiếp tục công việc.')
                : step === 'forgot-password'
                  ? t('Nhập email của bạn để nhận mã xác minh khôi phục mật khẩu.')
                  : otp
                    ? t('Nếu thông tin hợp lệ, mã xác minh 6 số sẽ được gửi đến email của bạn.')
                    : step === 'new-password'
                      ? t('Vui lòng tạo mật khẩu mới cho tài khoản của bạn.')
                      : step === 'password-updated'
                        ? t('Bạn có thể đăng nhập bằng mật khẩu mới.')
                        : t('Thông tin đăng nhập đã được xác minh.')}
            </Text>
            {otp && (
              <Text textAlign="center" fontWeight="600">
                {step === 'verify-login' ? fields.email : fields.recoveryEmail}
              </Text>
            )}
          </Stack>
          {(welcome || step === 'forgot-password') && (
            <RecoveryField name="recoveryEmail" label={t('Email')}>
              {(ref) => (
                <Stack gap={6}>
                  <Label fontSize={14} fontWeight="400">
                    {t('Email')}
                  </Label>
                  <InputField
                    ref={ref as never}
                    appearance="comfortable"
                    fontSize={16}
                    testID="sign-in-email"
                    aria-label={t('Email')}
                    value={welcome ? fields.email : fields.recoveryEmail}
                    onChangeText={field(welcome ? 'email' : 'recoveryEmail')}
                    placeholder={t('Email công việc')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={254}
                    keyboardType="email-address"
                    autoComplete="email"
                    disabled={busy}
                    // Signing in moves on to the password; recovery sends the code straight from the email.
                    returnKeyType={welcome ? 'next' : 'send'}
                    submitBehavior={welcome ? 'submit' : 'blurAndSubmit'}
                    onSubmitEditing={welcome ? () => password.current?.focus() : submit}
                  />
                </Stack>
              )}
            </RecoveryField>
          )}
          {otp && (
            <>
              <Label>{t('Mã xác minh')}</Label>
              <FieldGroup control={codeInput} name="code" label={t('Mã xác minh')}>
                <InputOTP
                  ref={codeInput}
                  containerProps={{ width: '100%' }}
                  $theme-dark={{ backgroundColor: '$gray4' }}
                  cellProps={{ '$theme-dark': { backgroundColor: '$gray4' } }}
                  testID="auth-code"
                  length={6}
                  gap={4}
                  value={fields.code}
                  aria-label={t('Mã xác minh')}
                  onChangeText={field('code')}
                  disabled={busy}
                  returnKeyType="done"
                  onSubmitEditing={submit}
                />
              </FieldGroup>
              <Button intent="ghost" disabled={busy} onPress={p.onResend}>
                {p.resendSeconds > 0 ? t('Gửi lại sau {0}s', p.resendSeconds) : t('Không nhận được mã? Gửi lại')}
              </Button>
            </>
          )}
          {step === 'forgot-password' && (
            <XStack gap={8} padding={12} backgroundColor="$subtle" borderRadius="$surface" alignItems="center">
              <Info size={22} />
              <Text flex={1}>
                {t('Chúng tôi sẽ gửi mã xác minh đến email này để bạn có thể đặt lại mật khẩu mới.')}
              </Text>
            </XStack>
          )}
          {step === 'new-password' && (
            <>
              <RecoveryField name="newPassword" label={t('Mật khẩu mới')}>
                {(ref) => (
                  <Stack gap={4}>
                    <Label>{t('Mật khẩu mới')}</Label>
                    <PasswordInput
                      ref={ref}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={128}
                      appearance="comfortable"
                      fontSize={16}
                      aria-label={t('Mật khẩu mới')}
                      value={fields.newPassword}
                      onChangeText={field('newPassword')}
                      autoComplete="new-password"
                      showPasswordLabel={t('Hiện mật khẩu mới')}
                      hidePasswordLabel={t('Ẩn mật khẩu mới')}
                      disabled={busy}
                    />
                  </Stack>
                )}
              </RecoveryField>
              <RecoveryField name="confirmation" label={t('Xác nhận mật khẩu')}>
                {(ref) => (
                  <Stack gap={4}>
                    <Label>{t('Xác nhận mật khẩu')}</Label>
                    <PasswordInput
                      ref={ref}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={128}
                      appearance="comfortable"
                      fontSize={16}
                      aria-label={t('Xác nhận mật khẩu')}
                      value={fields.confirmation}
                      onChangeText={field('confirmation')}
                      autoComplete="new-password"
                      showPasswordLabel={t('Hiện xác nhận mật khẩu')}
                      hidePasswordLabel={t('Ẩn xác nhận mật khẩu')}
                      disabled={busy}
                      onSubmitEditing={submit}
                    />
                  </Stack>
                )}
              </RecoveryField>
              <Stack gap={8} padding={12} backgroundColor="$subtle" borderRadius="$surface">
                <XStack gap={8} alignItems="center">
                  {p.passwordValid ? <CheckCircle color="$success" size={20} /> : <Circle size={20} />}
                  <Text flex={1}>{t('Từ 6 đến 128 ký tự, có chữ và số')}</Text>
                </XStack>
                <XStack gap={8} alignItems="center">
                  {p.passwordMatches ? <CheckCircle color="$success" size={20} /> : <Circle size={20} />}
                  <Text flex={1}>{t('Mật khẩu xác nhận trùng khớp')}</Text>
                </XStack>
              </Stack>
            </>
          )}
          {p.error && (
            <Text role="alert" accessibilityLiveRegion="polite" color="$actionDanger">
              {message(p.error)}
            </Text>
          )}
          {p.notice && (
            <ToastNotice tone="success" eventKey={p.notice}>
              {message(p.notice)}
            </ToastNotice>
          )}
          <Button
            testID="auth-submit"
            minHeight={48}
            height="auto"
            aria-busy={busy}
            // Problems show on their fields after the press; a code request during the wait shows its countdown.
            disabled={busy}
            onPress={done ? p.onBack : submit}
          >
            {busy ? <Spinner color="$primaryForeground" /> : null}
            {busy
              ? t('Đang xử lý')
              : welcome
                ? t('Đăng nhập')
                : step === 'verify-login'
                  ? t('Xác minh')
                  : step === 'forgot-password'
                    ? t('Gửi mã xác minh')
                    : step === 'verify-recovery'
                      ? t('Tiếp tục')
                      : step === 'new-password'
                        ? t('Lưu mật khẩu')
                        : t('Quay lại đăng nhập')}
          </Button>
          {step === 'forgot-password' && (
            <Button intent="ghost" disabled={busy} onPress={p.onBack}>
              {t('Quay lại đăng nhập')}
            </Button>
          )}
        </Stack>
      </FormScope>
    </AuthShell>
  );
}

export function AuthenticationPage(p: AuthenticationPageProps) {
  const { step, fields, busy } = p;
  const { t, message } = useMobileText();
  const [helpOpen, setHelpOpen] = useState(false);
  const loginProblems: FieldErrors<LoginField> =
    step === 'sign-in'
      ? signInFieldErrors({ email: fields.email.trim(), password: fields.password }, 'HOTEL')
      : step === 'verify-login'
        ? signInCodeFieldErrors(fields.code)
        : {};
  const form = useForm({ errors: translateFieldErrors(loginProblems, message), order: loginFieldOrder, busy });
  const { reset } = form;
  // Each step starts clean: its problems show only after its own submit press.
  useEffect(reset, [step, reset]);
  const submit = () => form.submit(p.onSubmit);
  if (step === 'sign-in' || step === 'verify-login')
    return (
      <FormScope form={form}>
        <AuthShell
          subtitle={t('Vận hành trong tầm tay')}
          welcome
          brandedWelcome={step === 'sign-in'}
          busy={busy}
          helpOpen={helpOpen}
          onHelp={setHelpOpen}
          onBack={p.onBack}
          update={p.updateFooter}
        >
          {step === 'sign-in' ? (
            <LoginPanel
              welcomeStyle
              error={p.error ? message(p.error) : null}
              notice={
                p.notice ? (
                  <ToastNotice tone="success" eventKey={p.notice}>
                    {message(p.notice)}
                  </ToastNotice>
                ) : undefined
              }
              busy={busy}
              errors={{ email: form.error('email'), password: form.error('password') }}
              onSubmit={submit}
              title={t('Đăng nhập')}
              subtitle={t('Đăng nhập để tiếp tục công việc.')}
              email={fields.email}
              password={fields.password}
              rememberEmail={p.rememberEmail}
              onEmail={(value) => p.onField('email', value)}
              onPassword={(value) => p.onField('password', value)}
              onRememberEmail={p.onRememberEmail}
              onForgotPassword={p.onForgotPassword}
              onHelp={() => {
                dismissKeyboard();
                setHelpOpen(true);
              }}
              labels={{
                email: t('Email'),
                emailPlaceholder: t('Email công việc'),
                password: t('Mật khẩu'),
                showPassword: t('Hiện mật khẩu'),
                hidePassword: t('Ẩn mật khẩu'),
                remember: t('Ghi nhớ email'),
                forgot: t('Quên mật khẩu?'),
                submit: t('Đăng nhập'),
                pending: t('Đang xử lý'),
                noAccount: t('Chưa có tài khoản?'),
                contact: t('Liên hệ quản lý.'),
              }}
            />
          ) : (
            <LoginVerificationPanel
              error={p.error ? message(p.error) : null}
              notice={
                p.notice ? (
                  <ToastNotice tone="success" eventKey={p.notice}>
                    {message(p.notice)}
                  </ToastNotice>
                ) : undefined
              }
              busy={busy}
              verifying={p.verifying}
              errors={{ code: form.error('code') }}
              onSubmit={submit}
              title={t('Xác minh đăng nhập')}
              subtitle={t('Nếu thông tin hợp lệ, mã xác minh 6 số sẽ được gửi đến email của bạn.')}
              email={fields.email}
              code={fields.code}
              length={6}
              onCode={(value) => p.onField('code', value)}
              onBack={p.onBack}
              onResend={p.onResend}
              onChangeAccount={p.onBack}
              labels={{
                back: t('Đăng nhập'),
                code: t('Mã xác minh'),
                submit: t('Xác minh'),
                pending: t('Đang xử lý'),
                resend: p.resendSeconds > 0 ? t('Gửi lại sau {0}s', p.resendSeconds) : t('Không nhận được mã? Gửi lại'),
                changeAccount: t('Quay lại đăng nhập'),
              }}
            />
          )}
        </AuthShell>
      </FormScope>
    );
  return <RecoveryPage {...p} />;
}
