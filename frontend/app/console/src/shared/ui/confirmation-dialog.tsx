import type { ReactNode } from 'react';
import { Button, Text, ToastNotice } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';

export function ConfirmationDialog({
  title,
  description,
  children,
  busy,
  blocked,
  error,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  description: ReactNode;
  children?: ReactNode;
  busy: boolean;
  blocked?: string;
  error?: string;
  confirmLabel: string;
  /** Defaults to "Hủy"; a dialog that only asks for a second look can say "Quay lại" instead. */
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useConsoleText();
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
            {cancelLabel ?? t('Hủy')}
          </Button>
          <Button disabled={busy || !!blocked} onPress={onConfirm}>
            {busy ? t('Đang xử lý…') : confirmLabel}
          </Button>
        </>
      }
    >
      <Text>{description}</Text>
      {children}
      {blocked && <Text role="note">{blocked}</Text>}
      {error && <ToastNotice tone="error">{error}</ToastNotice>}
    </DesktopOverlay>
  );
}
