import { useEffect, useRef, useState } from 'react';
import { Button, Field, FormScope, KeyRound, PasswordInput, Text, ToastNotice, YStack, useForm } from '@di/ui';
import type { ResetPasswordByLinkInput, ResetPasswordField } from '@repo/features/reset-owner-password';
import {
  resetPasswordFieldErrors,
  resetPasswordFieldOrder,
  resetPasswordServerField,
} from '@repo/features/reset-owner-password';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError, serverFieldError } from '@/shared/lib';
import { takeEmailLinkToken, onEmailLinkChanged } from '@/shared/platform';
import { BrandMark, LanguageMenu } from '@/shared/ui';
import styles from './authentication.module.css';

export function PasswordResetLinkPage({
  reset,
  onBack,
}: {
  reset: (input: ResetPasswordByLinkInput) => Promise<void>;
  onBack: () => void;
}) {
  const { t, message } = useConsoleText();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const loaded = useRef(false);
  const pending = useRef(false);
  const linkVersion = useRef(0);
  const values = { password, confirmation };
  const serverField = resetPasswordServerField(failure);
  // A short form: a failed attempt focuses the first problem, without a summary.
  const form = useForm({
    errors: translateFieldErrors(resetPasswordFieldErrors(values), message),
    order: resetPasswordFieldOrder,
    values,
    server: serverFieldError(failure, serverField, message),
    busy,
  });
  const resetForm = form.reset;
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      setToken(takeEmailLinkToken());
    }
    return onEmailLinkChanged((nextToken) => {
      linkVersion.current += 1;
      setToken(nextToken);
      setComplete(false);
      setPassword('');
      setConfirmation('');
      setFailure(null);
      resetForm();
    });
  }, [resetForm]);
  const validToken = token !== null && /^[A-Za-z0-9_-]{43}$/.test(token);
  const field = (
    name: ResetPasswordField,
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
  ) => (
    <Field
      label={label}
      name={name}
      id={id}
      hint={name === 'password' ? t('Từ 6 đến 128 ký tự, có chữ và số.') : undefined}
    >
      {(control) => (
        <PasswordInput
          id={control.id}
          aria-label={label}
          aria-invalid={control.invalid}
          aria-describedby={control.describedBy}
          showPasswordLabel={t('Hiện mật khẩu')}
          hidePasswordLabel={t('Ẩn mật khẩu')}
          appearance="desktop"
          autoComplete="new-password"
          value={value}
          onChangeText={onChange}
          maxLength={128}
          disabled={busy}
          startAdornment={null}
        />
      )}
    </Field>
  );
  async function submit() {
    if (pending.current || !token || !validToken) return;
    const version = linkVersion.current;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await reset({ token, password });
      if (version !== linkVersion.current) return;
      setComplete(true);
      setToken('');
      setPassword('');
      setConfirmation('');
    } catch (failure) {
      if (version === linkVersion.current) setFailure(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={styles.scene}>
      <div className={styles.layout}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <BrandMark size={60} />
            <div>
              <strong>StayFlow</strong>
              <span className={styles.consoleLabel}>CONSOLE</span>
            </div>
          </div>
          <LanguageMenu />
        </header>
        <main className={styles.content}>
          <form
            className={styles.form}
            aria-label={t('Đặt mật khẩu mới')}
            aria-busy={busy}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              form.submit(() => void submit());
            }}
          >
            <FormScope form={form}>
              <YStack gap={20}>
                <KeyRound size={28} color="$primary" />
                <Text role="heading" aria-level={1} fontSize={28} fontWeight="700">
                  {t(complete ? 'Đã đổi mật khẩu' : 'Đặt mật khẩu mới')}
                </Text>
                <Text muted>
                  {t(
                    complete
                      ? 'Mật khẩu đã được cập nhật. Hãy đăng nhập lại để tiếp tục.'
                      : 'Đặt mật khẩu mới cho tài khoản chủ khách sạn của bạn.',
                  )}
                </Text>
                {token === null && <Text muted>{t('Đang xử lý…')}</Text>}
                {!complete && token !== null && !validToken && (
                  <ToastNotice tone="error">
                    {t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu liên kết mới.')}
                  </ToastNotice>
                )}
                {!complete && validToken && (
                  <>
                    {field('password', 'link-password', t('Mật khẩu mới'), password, setPassword)}
                    {field('confirmation', 'link-confirmation', t('Xác nhận mật khẩu'), confirmation, setConfirmation)}
                    {!!failure && !serverField && (
                      <ToastNotice tone="error" eventKey={failure}>
                        {message(requestError(failure))}
                      </ToastNotice>
                    )}
                    <Button type="submit" disabled={busy}>
                      {t(busy ? 'Đang xử lý…' : 'Lưu mật khẩu mới')}
                    </Button>
                  </>
                )}
                <Button type="button" intent={complete ? 'primary' : 'ghost'} disabled={busy} onPress={onBack}>
                  {t('Quay lại đăng nhập')}
                </Button>
              </YStack>
            </FormScope>
          </form>
        </main>
      </div>
    </div>
  );
}
