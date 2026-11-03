import { useEffect } from 'react';
import {
  ToastNotice,
  Button,
  Text,
  Label,
  Input,
  InputOTP,
  PasswordInput,
  YStack,
  KeyRound,
  ArrowLeft,
  useForm,
} from '@di/ui';
import { hotelRecoveryFieldErrors, type RecoverPassword } from '@repo/features/recover-password';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { usePasswordRecovery } from '../model/use-password-recovery';
import styles from './authentication.module.css';

export function PasswordRecoveryForm({
  recovery,
  type,
  onBack,
}: {
  recovery: RecoverPassword;
  type: 'CONSOLE' | 'ADMIN';
  onBack: () => void;
}) {
  const { t, message } = useConsoleText();
  const form = usePasswordRecovery(recovery, type);
  const fields = {
    recoveryEmail: form.email,
    code: form.code,
    newPassword: form.password,
    confirmation: form.confirmation,
  };
  // The code screen and the password screen validate on their own press, as the same steps do in Extension and Mobile.
  const codeForm = useForm({
    errors: translateFieldErrors(hotelRecoveryFieldErrors('verify-recovery', fields), message),
    order: ['code'],
    values: { code: form.code },
    server: form.codeRefused
      ? { field: 'code', message: t('Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.') }
      : null,
    busy: form.busy,
  });
  const passwordForm = useForm({
    errors: translateFieldErrors(hotelRecoveryFieldErrors('new-password', fields), message),
    order: ['newPassword', 'confirmation'],
    busy: form.busy,
  });
  // The controls keep their own layout and DOM ids; a press with problems focuses the first invalid one.
  useEffect(() => {
    const focus = (id: string) => () => globalThis.document?.getElementById(id)?.focus();
    const handles = [
      codeForm.scope.register('code', { focus: focus('recovery-code') }),
      passwordForm.scope.register('newPassword', { focus: focus('recovery-password') }),
      passwordForm.scope.register('confirmation', { focus: focus('recovery-confirmation') }),
    ];
    return () => handles.forEach((remove) => remove());
  }, [codeForm.scope, passwordForm.scope]);
  const codeError = codeForm.error('code');
  const passwordError = passwordForm.error('newPassword');
  const confirmationError = passwordForm.error('confirmation');
  const complete = form.status === 'complete';
  const codeRequired = form.status === 'code-required' || form.status === 'resetting';
  const codeStep = codeRequired && form.step === 'code';
  const passwordStep = codeRequired && form.step === 'password';
  // Each visit to a screen starts without problems shown: the password screen on the way in, the code screen on back.
  const continueToPassword = () => {
    passwordForm.reset();
    form.continueWithCode();
  };
  const backToCode = () => {
    codeForm.reset();
    form.backToCode();
  };
  return (
    <form
      className={styles.form}
      aria-label={t('Khôi phục mật khẩu')}
      aria-busy={form.busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (!codeRequired) void form.request();
        else if (codeStep) codeForm.submit(continueToPassword);
        else passwordForm.submit(() => void form.reset());
      }}
    >
      <YStack gap={20}>
        <KeyRound size={28} color="$primary" />
        <YStack gap={12}>
          <YStack gap={4}>
            {(codeStep || passwordStep) && (
              <Text muted fontSize={13} lineHeight={18}>
                {t('Bước {0}/{1}', codeStep ? 1 : 2, 2)}
              </Text>
            )}
            <Text role="heading" aria-level={1} fontSize={28} lineHeight={34} fontWeight="700">
              {complete
                ? t('Đã đổi mật khẩu')
                : passwordStep
                  ? t('Đặt mật khẩu mới')
                  : codeStep
                    ? t('Nhập mã xác minh')
                    : t('Quên mật khẩu?')}
            </Text>
          </YStack>
          <Text muted fontSize={14} lineHeight={22}>
            {complete
              ? t('Mật khẩu đã được cập nhật. Hãy đăng nhập lại để tiếp tục.')
              : passwordStep
                ? t('Đặt mật khẩu mới cho {0}.', form.email)
                : codeStep
                  ? t('Nếu tài khoản tồn tại, mã xác minh đã được gửi đến {0}.', form.email)
                  : type === 'ADMIN'
                    ? t('Nhập email tài khoản để nhận mã đặt lại mật khẩu.')
                    : t(
                        'Nếu email có tài khoản StayFlow, chúng tôi sẽ gửi mã OTP. Mật khẩu mới áp dụng cho mọi vai trò của email này.',
                      )}
          </Text>
        </YStack>
        {!complete && !codeRequired && (
          <YStack gap={8}>
            <Label htmlFor="recovery-email">{t('Email')}</Label>
            <Input
              appearance="desktop"
              id="recovery-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder={t(type === 'ADMIN' ? 'ten@diid.vn' : 'ten@khachsan.vn')}
              height={46}
              maxLength={254}
              value={form.email}
              onChangeText={form.setEmail}
              disabled={form.busy}
            />
          </YStack>
        )}
        {codeStep && (
          <YStack gap={16}>
            <YStack gap={8}>
              <Label htmlFor="recovery-code">{t('Mã xác minh')}</Label>
              <InputOTP
                id="recovery-code"
                aria-label={t('Mã xác minh')}
                length={6}
                value={form.code}
                onChangeText={form.setCode}
                disabled={form.busy}
                aria-invalid={!!codeError}
                aria-describedby={codeError ? 'recovery-code-error' : undefined}
              />
              {codeError && (
                <Text id="recovery-code-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                  {codeError}
                </Text>
              )}
            </YStack>
            <Button type="button" intent="ghost" disabled={form.busy} onPress={() => void form.request()}>
              {form.remaining > 0 ? t('Gửi lại mã sau {0}s', form.remaining) : t('Gửi lại mã')}
            </Button>
          </YStack>
        )}
        {passwordStep && (
          <YStack gap={16}>
            <YStack gap={8}>
              <Label htmlFor="recovery-password">{t('Mật khẩu mới')}</Label>
              <div>
                <PasswordInput
                  appearance="desktop"
                  id="recovery-password"
                  aria-label={t('Mật khẩu mới')}
                  autoComplete="new-password"
                  placeholder={t('Ít nhất 6 ký tự, có chữ và số')}
                  value={form.password}
                  onChangeText={form.setPassword}
                  maxLength={128}
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? 'recovery-password-error' : undefined}
                  showPasswordLabel={t('Hiện mật khẩu mới')}
                  hidePasswordLabel={t('Ẩn mật khẩu mới')}
                  disabled={form.busy}
                  startAdornment={null}
                  height={44}
                  containerProps={{ minHeight: 46 }}
                />
              </div>
              {passwordError ? (
                <Text id="recovery-password-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                  {passwordError}
                </Text>
              ) : (
                <Text muted fontSize={12}>
                  {t('Từ 6 đến 128 ký tự, có chữ và số.')}
                </Text>
              )}
            </YStack>
            <YStack gap={8}>
              <Label htmlFor="recovery-confirmation">{t('Xác nhận mật khẩu')}</Label>
              <div>
                <PasswordInput
                  appearance="desktop"
                  id="recovery-confirmation"
                  aria-label={t('Xác nhận mật khẩu')}
                  autoComplete="new-password"
                  placeholder={t('Nhập lại mật khẩu mới')}
                  value={form.confirmation}
                  onChangeText={form.setConfirmation}
                  maxLength={128}
                  aria-invalid={!!confirmationError}
                  aria-describedby={confirmationError ? 'recovery-confirmation-error' : undefined}
                  showPasswordLabel={t('Hiện mật khẩu xác nhận')}
                  hidePasswordLabel={t('Ẩn mật khẩu xác nhận')}
                  disabled={form.busy}
                  startAdornment={null}
                  height={44}
                  containerProps={{ minHeight: 46 }}
                />
              </div>
              {confirmationError && (
                <Text id="recovery-confirmation-error" fontSize={12} lineHeight={16} color="$desktopDangerText">
                  {confirmationError}
                </Text>
              )}
            </YStack>
          </YStack>
        )}
        {form.error && (
          <ToastNotice tone="error" eventKey={form.error}>
            {message(form.error)}
          </ToastNotice>
        )}
        {!complete && (
          <Button type="submit" disabled={form.busy}>
            {form.busy
              ? t('Đang xử lý…')
              : passwordStep
                ? t('Lưu mật khẩu mới')
                : codeStep
                  ? t('Tiếp tục')
                  : t('Gửi mã xác minh')}
          </Button>
        )}
        <Button
          type="button"
          intent={complete ? 'primary' : 'ghost'}
          disabled={form.busy}
          onPress={passwordStep ? backToCode : onBack}
        >
          <ArrowLeft size={16} color={complete ? '$primaryForeground' : '$actionTextThemed'} />{' '}
          {passwordStep ? t('Quay lại bước trước') : t('Quay lại đăng nhập')}
        </Button>
      </YStack>
    </form>
  );
}
