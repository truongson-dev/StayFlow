import { useRef, type ComponentRef, type ReactNode } from 'react';
import { ToastNotice, Button, FieldGroup, FormScope, Text, InputOTP, VerifyCodeButton, useForm } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import styles from './verification-dialog.module.css';

/** Email OTP confirmation of Owner actions (room, room type and floor deactivation, room
 * reactivation, PMS mode and business policies). The caller owns the feature proof,
 * mutations and whether the OTP stage is shown. */
export function VerificationDialog({
  title,
  description,
  verifying,
  hasProof,
  busy,
  confirming,
  code,
  onCodeChange,
  codeError: refusal,
  codeLabel,
  confirmLabel,
  requestLabel,
  blocked,
  error,
  onConfirm,
  onRequestCode,
  onClose,
}: {
  title: string;
  description: ReactNode;
  /** True once a challenge was issued and the OTP input should be shown. */
  verifying: boolean;
  hasProof: boolean;
  busy: boolean;
  /** The entered code is being checked. */
  confirming: boolean;
  code: string;
  onCodeChange: (value: string) => void;
  /** Why the caller's feature refuses `code`, translated; shown under the cells once Confirm is pressed. */
  codeError?: string;
  codeLabel: string;
  confirmLabel: string;
  /** Primary button label while no challenge exists yet. */
  requestLabel: string;
  /** Reason the action cannot start yet; shown instead of offering a code. */
  blocked?: string;
  error?: string;
  onConfirm: () => void;
  onRequestCode: () => void;
  onClose: () => void;
}) {
  const { t } = useConsoleText();
  const form = useForm({ errors: { code: verifying ? refusal : undefined }, order: ['code'], busy });
  // The code cells share one label; a refused confirm focuses the first one.
  const codeInput = useRef<ComponentRef<typeof InputOTP>>(null);
  return (
    <DesktopOverlay
      showClose
      closeDisabled={busy}
      mode="dialog"
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button intent="outline" disabled={busy} onPress={onClose}>
            {t('Hủy')}
          </Button>
          <VerifyCodeButton
            verifying={confirming}
            disabled={busy || !!blocked || (verifying && !hasProof)}
            onPress={() => (verifying ? form.submit(onConfirm) : onRequestCode())}
          >
            {busy ? t('Đang xử lý…') : verifying ? confirmLabel : requestLabel}
          </VerifyCodeButton>
        </>
      }
    >
      <Text>{description}</Text>
      {blocked && (
        <div role="note" className={styles.blocked}>
          {blocked}
        </div>
      )}
      {verifying && (
        <>
          <Text>{t('Nhập mã 6 chữ số gửi tới email của bạn.')}</Text>
          <FormScope form={form}>
            <FieldGroup name="code" label={codeLabel} control={codeInput}>
              <InputOTP
                ref={codeInput}
                segmented
                length={6}
                value={code}
                onChangeText={onCodeChange}
                aria-label={codeLabel}
                aria-invalid={!!form.error('code')}
                disabled={busy}
              />
            </FieldGroup>
          </FormScope>
        </>
      )}
      {verifying && !busy && !hasProof && (
        <Button intent="outline" onPress={onRequestCode}>
          {t('Yêu cầu mã mới')}
        </Button>
      )}
      {error && <ToastNotice tone="error">{error}</ToastNotice>}
    </DesktopOverlay>
  );
}
