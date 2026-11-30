import { FieldGroup, FormScope, LoginPanel, LoginVerificationPanel, useForm, type FormModel } from '@di/ui';
import { hotelRecoveryFieldErrors, hotelRecoveryFieldOrder } from '@repo/features/recover-password';
import { signInCodeFieldErrors, signInFieldErrors } from '@repo/features/sign-in';
import { translateFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { Fragment, useEffect, type FormEvent, type ReactNode, useRef, type ComponentRef } from 'react';
import {
  ToastNotice,
  ArrowLeft,
  ArrowRight,
  Button,
  Check,
  CheckCircle,
  Info,
  InputField,
  Input,
  InputOTP,
  Label,
  LockKeyhole,
  PasswordInput,
  Send,
  Separator,
  Spinner,
  SvgAsset,
  Text,
  XStack,
  YStack,
  authNewPasswordAsset,
  authRecoveryMailAsset,
  authRecoveryKeyAsset,
  authRecoveryHelpAsset,
  authVerificationAsset,
  authPasswordSuccessAsset,
} from '@di/ui';
import { translateMessage, translateUi } from '@/shared/lib';
import { AuthShell } from '@/widgets/auth-shell';
import type { AuthenticationPageProps } from '../model/authentication.types';

function AuthForm({ children, submit }: { children: ReactNode; submit: () => void }) {
  return (
    <form
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16, margin: 0 }}
    >
      {children}
    </form>
  );
}
function MaskedEmail({ email }: { email: string }) {
  const [name = '', domain = ''] = email.split('@');
  return (
    <Text color="$primary" fontWeight="600" textAlign="center">
      {name.slice(0, 2)}***{domain ? `@${domain}` : ''}
    </Text>
  );
}
function Note({ children, fullWidth = false }: { children: ReactNode; fullWidth?: boolean }) {
  return (
    <XStack
      padding={12}
      paddingHorizontal={12}
      gap={8}
      width={fullWidth ? '100%' : undefined}
      backgroundColor="$subtle"
      borderRadius={12}
      alignItems="center"
    >
      <Info size={22} color="$primary" />
      <Text flex={1} minWidth={0} variant="caption" color="$primary">
        {children}
      </Text>
    </XStack>
  );
}
function RecoveryProgress({ current }: { current: 2 | 3 }) {
  const labels = ['Email', translateUi('Nhập mã'), translateUi('Mật khẩu mới')];
  return (
    <YStack gap={4} paddingTop={12} aria-label={translateUi('Tiến trình khôi phục mật khẩu')}>
      <XStack alignItems="center" paddingHorizontal={32} gap={8} aria-hidden={true}>
        {[1, 2, 3].map((number) => (
          <Fragment key={number}>
            {number > 1 && <Separator flex={1} borderColor={number <= current ? '$primary' : '$borderColor'} />}
            <YStack
              width={24}
              height={24}
              flexShrink={0}
              borderRadius={number < current ? 4 : 12}
              backgroundColor={number <= current ? '$primary' : '$subtle'}
              alignItems="center"
              justifyContent="center"
            >
              {number < current ? (
                <Check size={16} color="$primaryForeground" />
              ) : (
                <Text color={number === current ? '$primaryForeground' : '$muted'}>{number}</Text>
              )}
            </YStack>
          </Fragment>
        ))}
      </XStack>
      <XStack gap={8}>
        {labels.map((label, index) => (
          <Text
            key={label}
            flex={1}
            variant="caption"
            textAlign="center"
            fontWeight={index + 1 === current ? '600' : '400'}
            color={index + 1 === current ? '$color' : index + 1 < current ? '$primary' : '$muted'}
            aria-current={index + 1 === current ? 'step' : undefined}
          >
            {label}
          </Text>
        ))}
      </XStack>
    </YStack>
  );
}

const authFieldOrder = ['email', 'password', ...hotelRecoveryFieldOrder] as const;
type AuthField = (typeof authFieldOrder)[number];
type AuthForm = FormModel<AuthField, never>;

/** The problems of the current step: credentials, the login code, or the recovery step's fields. */
function authFieldErrors({ step, fields: f }: AuthenticationPageProps): FieldErrors<AuthField> {
  if (step === 'sign-in') return signInFieldErrors({ email: f.email.trim(), password: f.password }, 'HOTEL');
  if (step === 'verify-login') return signInCodeFieldErrors(f.code);
  if (step === 'forgot-password' || step === 'verify-recovery' || step === 'new-password')
    return hotelRecoveryFieldErrors(step, f);
  return {};
}

function RecoveryPage(p: AuthenticationPageProps & { form: AuthForm; submitStep: () => void }) {
  const { fields: f, step, busy, locale, form } = p;

  const codeInput = useRef<ComponentRef<typeof Input>>(null);
  const recoveryEmailInput = useRef<ComponentRef<typeof InputField>>(null);
  const newPasswordInput = useRef<ComponentRef<typeof PasswordInput>>(null);
  const confirmationInput = useRef<ComponentRef<typeof PasswordInput>>(null);
  const otp = step === 'verify-login' || step === 'verify-recovery';
  const resendTime = `${String(Math.floor(p.resendSeconds / 60)).padStart(2, '0')}:${String(p.resendSeconds % 60).padStart(2, '0')}`;
  const title = {
    'sign-in': translateUi('Đăng nhập'),
    'verify-login': translateUi('Xác thực đăng nhập'),
    'forgot-password': translateUi('Quên mật khẩu?'),
    'verify-recovery': translateUi('Xác minh khôi phục mật khẩu'),
    'new-password': translateUi('Đặt mật khẩu mới'),
    'password-updated': translateUi('Mật khẩu đã được cập nhật'),
    session: translateUi('Đã đăng nhập'),
  }[step];
  const backLabel =
    step === 'verify-recovery' || step === 'new-password' ? translateUi('Quên mật khẩu') : translateUi('Đăng nhập');
  const showBack = ['verify-login', 'forgot-password', 'verify-recovery', 'new-password'].includes(step);
  const icon =
    step === 'verify-login' ? (
      <SvgAsset asset={authVerificationAsset} />
    ) : step === 'forgot-password' ? (
      <SvgAsset asset={authRecoveryKeyAsset} />
    ) : step === 'verify-recovery' ? (
      <SvgAsset asset={authRecoveryMailAsset} />
    ) : step === 'new-password' ? (
      <SvgAsset asset={authNewPasswordAsset} />
    ) : (
      <LockKeyhole size={32} color="$primary" />
    );
  const passwordProps = {
    showPasswordLabel: translateUi('Hiện mật khẩu'),
    hidePasswordLabel: translateUi('Ẩn mật khẩu'),
    disabled: busy,
    autoCapitalize: 'none' as const,
    autoCorrect: false,
  };
  const submit = (label: string, icon?: ReactNode) => (
    <Button type="submit" minHeight={48} height="auto" width="100%" disabled={busy} aria-busy={busy}>
      {busy ? <Spinner size="small" color="$primaryForeground" /> : icon}
      <Text color="$primaryForeground" variant="button">
        {busy ? translateUi('Đang xử lý…') : label}
      </Text>
    </Button>
  );
  return (
    <AuthShell
      compactHeader={step !== 'sign-in'}
      hotelName={p.hotel.name}
      update={p.updateFooter}
      locale={locale}
      helpOpen={p.helpOpen}
      languageOpen={p.languageOpen}
      onHelp={p.onHelp}
      onLanguageMenu={p.onLanguageMenu}
      onLocale={p.onLocale}
    >
      <YStack gap={step === 'sign-in' ? 20 : 12} flexGrow={1} flexShrink={0} data-screen={step}>
        {showBack && (
          <Button intent="link" alignSelf="flex-start" disabled={busy} onPress={p.onBack}>
            <ArrowLeft size={20} color="$actionTextThemed" />
            {backLabel}
          </Button>
        )}
        {step === 'password-updated' ? (
          <YStack alignItems="center" paddingTop={4}>
            <SvgAsset asset={authPasswordSuccessAsset} />
          </YStack>
        ) : (
          step !== 'session' &&
          step !== 'sign-in' && (
            <YStack
              width={56}
              height={56}
              borderRadius={14}
              backgroundColor="$subtle"
              alignSelf="center"
              alignItems="center"
              justifyContent="center"
            >
              {icon}
            </YStack>
          )
        )}
        <YStack gap={6} alignItems={step === 'sign-in' ? 'flex-start' : 'center'}>
          <Text
            role="heading"
            aria-level={1}
            margin={0}
            variant="hero"
            fontSize={step === 'verify-recovery' ? 22 : 24}
            lineHeight={step === 'verify-recovery' ? 24 : 30}
            maxWidth={step === 'verify-recovery' ? 240 : '100%'}
            textAlign={step === 'sign-in' ? 'left' : 'center'}
          >
            {title}
          </Text>
          {step === 'sign-in' && (
            <Text fontSize={15} lineHeight={22} color="$muted" textAlign="left">
              {translateUi('Đăng nhập để tiếp tục công việc.')}
            </Text>
          )}
          {step === 'forgot-password' && (
            <Text variant="subtitle" color="$muted" textAlign="center">
              {translateUi('Nhập email công việc để nhận hướng dẫn đặt lại mật khẩu.')}
            </Text>
          )}
          {otp && (
            <>
              <Text variant={step === 'verify-recovery' ? 'body' : 'subtitle'} color="$muted" textAlign="center">
                {step === 'verify-login'
                  ? translateUi('Nhập mã {0} số đã gửi đến', p.otpLength)
                  : translateUi('Nếu tài khoản tồn tại, mã đã được gửi đến')}
              </Text>
              <MaskedEmail email={step === 'verify-login' ? f.email : f.recoveryEmail} />
            </>
          )}
          {step === 'new-password' && (
            <Text color="$muted" textAlign="center">
              {translateUi('Tạo mật khẩu mới cho tài khoản của bạn.')}
            </Text>
          )}
          {step === 'password-updated' && (
            <Text variant="subtitle" color="$muted" textAlign="center">
              {translateUi('Bạn có thể đăng nhập bằng mật khẩu mới để tiếp tục công việc.')}
            </Text>
          )}
        </YStack>
        {p.error && (
          <Text id="auth-error" role="alert" color="$actionDanger">
            {translateUi(p.error)}
          </Text>
        )}
        {p.notice && (
          <ToastNotice tone="success" eventKey={p.notice}>
            {translateMessage(p.notice)}
          </ToastNotice>
        )}
        {p.discardOpen && (
          <YStack
            role="alertdialog"
            aria-modal={false}
            aria-label={translateUi('Bỏ thay đổi?')}
            backgroundColor="$background"
            borderWidth={1}
            borderColor="$borderColor"
            padding={16}
            gap={24}
            borderRadius="$field"
          >
            <Text fontSize={18} fontWeight="600">
              {translateUi('Bỏ thay đổi?')}
            </Text>
            <Text>{translateUi('Mật khẩu mới chưa được lưu. Bạn muốn tiếp tục chỉnh sửa hay bỏ thay đổi?')}</Text>
            <Button onPress={p.onKeepEditing}>{translateUi('Tiếp tục chỉnh sửa')}</Button>
            <Button intent="danger" onPress={p.onDiscard}>
              {translateUi('Bỏ thay đổi')}
            </Button>
          </YStack>
        )}
        {otp && (
          <>
            <AuthForm submit={p.submitStep}>
              <YStack gap={6}>
                <Label alignSelf="center" textAlign="center" fontSize={14} fontWeight="400" htmlFor="auth-code">
                  {translateUi('Mã xác thực')}
                </Label>
                <FieldGroup control={codeInput} name="code" label={translateUi('Mã xác thực')} gap={6}>
                  <InputOTP
                    ref={codeInput}
                    containerProps={{ alignSelf: 'center' }}
                    id="auth-code"
                    aria-describedby={p.error ? 'auth-error' : undefined}
                    aria-label={translateUi('Mã xác thực')}
                    value={f.code}
                    length={p.otpLength}
                    gap={4}
                    cellProps={{ height: 44, borderRadius: 8 }}
                    onChangeText={(v) => p.onField('code', v)}
                    disabled={busy}
                  />
                </FieldGroup>
              </YStack>
              <Text variant="caption" color="$muted" textAlign="center">
                {translateUi('Mã có hiệu lực 10 phút. Kiểm tra email mới nhất.')}
              </Text>
              {submit(step === 'verify-login' ? translateUi('Xác thực') : translateUi('Tiếp tục'))}
            </AuthForm>
            {step === 'verify-recovery' && (
              <Text variant="caption" color="$muted" textAlign="center">
                {translateUi('Mã sẽ được kiểm tra khi bạn lưu mật khẩu mới.')}
              </Text>
            )}
            <XStack
              gap={6}
              marginHorizontal={0}
              minHeight={step === 'verify-login' ? 52 : undefined}
              paddingHorizontal={step === 'verify-login' ? 18 : 0}
              paddingVertical={step === 'verify-login' ? 10 : 0}
              backgroundColor={step === 'verify-login' ? '$operationsSurfaceSubtle' : undefined}
              flexWrap="wrap"
              justifyContent="center"
              alignItems="center"
            >
              <Text color="$muted">{translateUi('Chưa nhận được mã?')}</Text>
              <Button intent={step === 'verify-login' ? 'secondary' : 'link'} disabled={busy} onPress={p.onResend}>
                {p.resendSeconds > 0 ? translateUi('Gửi lại sau {0}', resendTime) : translateUi('Gửi lại mã')}
              </Button>
            </XStack>
            <Button intent="link" alignSelf="center" disabled={busy} onPress={p.onChangeEmail}>
              {step === 'verify-login' ? translateUi('Dùng tài khoản khác') : translateUi('Thay đổi email')}
            </Button>
            <YStack marginTop={12}>
              <Note fullWidth>
                {step === 'verify-login'
                  ? translateUi('Không chia sẻ mã xác thực với bất kỳ ai.')
                  : translateUi('Kiểm tra cả thư mục Spam hoặc Thư rác.')}
              </Note>
            </YStack>
            {step === 'verify-recovery' && <RecoveryProgress current={2} />}
          </>
        )}
        {step === 'forgot-password' && (
          <>
            <AuthForm submit={p.submitStep}>
              <YStack gap={6}>
                <Label fontSize={14} fontWeight="400" htmlFor="recovery-email">
                  {translateUi('Email')}
                </Label>
                <FieldGroup control={recoveryEmailInput} name="recoveryEmail" label={translateUi('Email')} gap={6}>
                  <InputField
                    ref={recoveryEmailInput}
                    height={44}
                    containerProps={{ height: 44, borderRadius: 10 }}
                    id="recovery-email"
                    aria-invalid={form.error('recoveryEmail') ? true : undefined}
                    value={f.recoveryEmail}
                    onChangeText={(v) => p.onField('recoveryEmail', v)}
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={254}
                    disabled={busy}
                  />
                </FieldGroup>
              </YStack>
              {submit(translateUi('Gửi mã xác minh'), <Send size={22} color="$primaryForeground" />)}
            </AuthForm>
            <Text variant="caption" color="$muted" textAlign="center">
              {translateUi('Nếu email có trong hệ thống, mã xác minh sẽ được gửi đến hộp thư của bạn.')}
            </Text>
            <XStack
              gap={12}
              minHeight={65}
              paddingHorizontal={12}
              borderRadius={12}
              paddingVertical={10}
              backgroundColor="$operationsInfoSurface"
              alignItems="center"
            >
              <SvgAsset asset={authRecoveryHelpAsset} />
              <YStack flex={1} minWidth={0} gap={2}>
                <Text color="$primary" fontWeight="600">
                  {translateUi('Không truy cập được email?')}
                </Text>
                <Button intent="link" height="auto" onPress={p.onHelp}>
                  <Text color="$muted" variant="caption">
                    {translateUi('Liên hệ quản lý khách sạn để được hỗ trợ.')}
                  </Text>
                </Button>
              </YStack>
            </XStack>
            <Button intent="link" alignSelf="center" disabled={busy} onPress={p.onReturnLogin}>
              <ArrowLeft size={22} color="$actionTextThemed" />
              {translateUi('Quay lại đăng nhập')}
            </Button>
          </>
        )}
        {step === 'new-password' && (
          <>
            <AuthForm submit={p.submitStep}>
              <YStack gap={6}>
                <Label fontSize={14} fontWeight="400" htmlFor="new-password">
                  {translateUi('Mật khẩu mới')}
                </Label>
                <FieldGroup control={newPasswordInput} name="newPassword" label={translateUi('Mật khẩu mới')} gap={6}>
                  <PasswordInput
                    ref={newPasswordInput}
                    id="new-password"
                    aria-invalid={form.error('newPassword') ? true : undefined}
                    value={f.newPassword}
                    onChangeText={(v) => p.onField('newPassword', v)}
                    maxLength={128}
                    autoComplete="new-password"
                    {...passwordProps}
                  />
                </FieldGroup>
              </YStack>
              <YStack gap={6}>
                <Label fontSize={14} fontWeight="400" htmlFor="confirm-password">
                  {translateUi('Nhập lại mật khẩu mới')}
                </Label>
                <FieldGroup
                  control={confirmationInput}
                  name="confirmation"
                  label={translateUi('Nhập lại mật khẩu mới')}
                  gap={6}
                >
                  <PasswordInput
                    ref={confirmationInput}
                    id="confirm-password"
                    aria-invalid={form.error('confirmation') ? true : undefined}
                    value={f.confirmation}
                    onChangeText={(v) => p.onField('confirmation', v)}
                    maxLength={128}
                    autoComplete="new-password"
                    {...passwordProps}
                  />
                </FieldGroup>
              </YStack>
              <YStack gap={6} aria-live="polite">
                <XStack gap={6} alignItems="center">
                  <CheckCircle size={20} color={p.passwordLongEnough ? '$success' : '$muted'} />
                  <Text color={p.passwordLongEnough ? '$success' : '$muted'}>
                    {translateUi('Từ 6 đến 128 ký tự, có chữ và số')}
                  </Text>
                </XStack>
                <XStack gap={6} alignItems="center">
                  <CheckCircle size={20} color={p.passwordMatches ? '$success' : '$muted'} />
                  <Text color={p.passwordMatches ? '$success' : '$muted'}>
                    {p.passwordMatches
                      ? translateUi('Hai mật khẩu trùng khớp')
                      : translateUi('Nhập hai mật khẩu trùng khớp')}
                  </Text>
                </XStack>
              </YStack>
              <Text variant="caption" color="$muted">
                {translateUi('Ưu tiên mật khẩu dài, dễ nhớ và riêng biệt.')}
              </Text>
              {submit(translateUi('Lưu mật khẩu mới'))}
            </AuthForm>
            <Note fullWidth>{translateUi('Sau khi đổi mật khẩu, vui lòng đăng nhập lại.')}</Note>
            <RecoveryProgress current={3} />
          </>
        )}
        {step === 'password-updated' && (
          <>
            <XStack
              marginTop={12}
              gap={12}
              paddingHorizontal={8}
              paddingVertical={12}
              borderWidth={1}
              borderColor="$borderColor"
              borderRadius="$field"
              alignItems="center"
            >
              <YStack
                width={55}
                height={55}
                borderRadius={28}
                backgroundColor="$subtle"
                alignItems="center"
                justifyContent="center"
              >
                <Text color="$primary" fontSize={22}>
                  {f.recoveryEmail.slice(0, 2).toLocaleUpperCase(locale)}
                </Text>
              </YStack>
              <YStack gap={4} flex={1}>
                <Text fontWeight="600">{translateUi('Tài khoản')}</Text>
                <MaskedEmail email={f.recoveryEmail} />
                {p.hotel.name && <Text color="$muted">{p.hotel.name}</Text>}
              </YStack>
            </XStack>
            <Button onPress={p.onReturnLogin}>
              <ArrowRight size={24} color="$primaryForeground" />
              {translateUi('Về trang đăng nhập')}
            </Button>
            <Text variant="caption" color="$muted" textAlign="center">
              {translateUi('Dùng mật khẩu mới trong lần đăng nhập tiếp theo.')}
            </Text>
          </>
        )}
        {step === 'session' && p.session && (
          <YStack gap={16}>
            {p.session.loading ? (
              <Spinner aria-label={translateUi('Đang tải tài khoản')} />
            ) : p.session.failed ? (
              <>
                <Note>
                  {translateUi(p.session.message) ??
                    translateUi('Chưa tải được thông tin tài khoản và quyền truy cập.')}
                </Note>
                {p.onOpenConsole && <Button onPress={p.onOpenConsole}>{translateUi('Mở Console')}</Button>}
                <Button disabled={busy} onPress={p.onRetrySession}>
                  {translateUi('Thử lại')}
                </Button>
              </>
            ) : (
              <>
                <Text textAlign="center">{p.session.identity?.email}</Text>
                <Note>
                  {p.session.access?.permissionCodes.length
                    ? translateUi('Phiên làm việc đã sẵn sàng.')
                    : translateUi('Tài khoản chưa được cấp quyền nghiệp vụ. Liên hệ quản lý khách sạn.')}
                </Note>
              </>
            )}
            <Button intent="danger" disabled={busy || p.session.loading} onPress={p.onSignOut}>
              {busy ? translateUi('Đang đăng xuất…') : translateUi('Đăng xuất')}
            </Button>
          </YStack>
        )}
      </YStack>
    </AuthShell>
  );
}

export function AuthenticationPage(p: AuthenticationPageProps) {
  const { step, fields: f, busy, locale } = p;
  const form = useForm({
    errors: translateFieldErrors(authFieldErrors(p), translateMessage),
    order: authFieldOrder,
    busy,
  });
  const { reset } = form;
  // Each step starts clean: its problems show only after its own submit press.
  useEffect(reset, [step, reset]);
  const submitStep = () => form.submit(p.onSubmit);
  if (step === 'sign-in' || step === 'verify-login')
    return (
      <FormScope form={form}>
        <AuthShell
          subtitle={translateUi('Vận hành khách sạn')}
          hotelName={p.hotel.name}
          update={p.updateFooter}
          locale={locale}
          helpOpen={p.helpOpen}
          languageOpen={p.languageOpen}
          onHelp={p.onHelp}
          onLanguageMenu={p.onLanguageMenu}
          onLocale={p.onLocale}
        >
          {step === 'sign-in' ? (
            <LoginPanel
              error={p.error ? translateUi(p.error) : null}
              notice={
                p.notice ? (
                  <ToastNotice tone="success" eventKey={p.notice}>
                    {translateMessage(p.notice)}
                  </ToastNotice>
                ) : undefined
              }
              busy={busy}
              errors={{ email: form.error('email'), password: form.error('password') }}
              onSubmit={submitStep}
              title={translateUi('Đăng nhập')}
              subtitle={translateUi('Đăng nhập để tiếp tục công việc.')}
              email={f.email}
              password={f.password}
              rememberEmail={f.rememberEmail}
              onEmail={(value) => p.onField('email', value)}
              onPassword={(value) => p.onField('password', value)}
              onRememberEmail={(value) => p.onField('rememberEmail', value)}
              onForgotPassword={p.onForgotPassword}
              onHelp={p.onHelp}
              labels={{
                email: translateUi('Email'),
                emailPlaceholder: translateUi('Email công việc'),
                password: translateUi('Mật khẩu'),
                showPassword: translateUi('Hiện mật khẩu'),
                hidePassword: translateUi('Ẩn mật khẩu'),
                remember: translateUi('Ghi nhớ email'),
                forgot: translateUi('Quên mật khẩu?'),
                submit: translateUi('Đăng nhập'),
                pending: translateUi('Đang xử lý'),
                noAccount: translateUi('Chưa có tài khoản?'),
                contact: translateUi('Liên hệ quản lý.'),
              }}
            />
          ) : (
            <LoginVerificationPanel
              error={p.error ? translateUi(p.error) : null}
              notice={
                p.notice ? (
                  <ToastNotice tone="success" eventKey={p.notice}>
                    {translateMessage(p.notice)}
                  </ToastNotice>
                ) : undefined
              }
              busy={busy}
              verifying={p.verifying}
              errors={{ code: form.error('code') }}
              onSubmit={submitStep}
              title={translateUi('Xác minh đăng nhập')}
              subtitle={translateUi('Nếu thông tin hợp lệ, mã xác minh 6 số sẽ được gửi đến email của bạn.')}
              email={f.email}
              code={f.code}
              length={p.otpLength}
              onCode={(value) => p.onField('code', value)}
              onBack={p.onBack}
              onResend={p.onResend}
              onChangeAccount={p.onChangeEmail}
              labels={{
                back: translateUi('Đăng nhập'),
                code: translateUi('Mã xác minh'),
                submit: translateUi('Xác minh'),
                pending: translateUi('Đang xử lý'),
                resend:
                  p.resendSeconds > 0
                    ? translateUi('Gửi lại sau {0}s', p.resendSeconds)
                    : translateUi('Không nhận được mã? Gửi lại'),
                changeAccount: translateUi('Quay lại đăng nhập'),
              }}
            />
          )}
        </AuthShell>
      </FormScope>
    );
  return (
    <FormScope form={form}>
      <RecoveryPage {...p} form={form} submitStep={submitStep} />
    </FormScope>
  );
}
