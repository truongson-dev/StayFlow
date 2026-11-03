import type { ReactNode } from 'react';
import { Button, Text, ToastNotice } from '@di/ui';
import { CardActionsMenu, DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

/** The checkout dialog's ⋮ menu, the same for a stay and for a whole booking: cancelling the checkout request. */
export function CheckoutActionsMenu({ onCancel }: { onCancel: () => void }) {
  const { t } = useConsoleText();
  return (
    <CardActionsMenu
      label={t('Thao tác trả phòng')}
      options={[{ label: t('Hủy yêu cầu trả phòng'), destructive: true, onSelect: onCancel }]}
    />
  );
}

/** Asks before the checkout request is cancelled; [children] says what the stay keeps. */
export function CancelCheckoutDialog({
  busy,
  error,
  onBack,
  onConfirm,
  children,
}: {
  busy: boolean;
  error: unknown;
  onBack: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const { t, message } = useConsoleText();
  return (
    <DesktopOverlay
      mode="dialog"
      showClose
      title={t('Hủy yêu cầu trả phòng?')}
      onClose={onBack}
      closeDisabled={busy}
      footer={
        <>
          <DesktopOverlayClose intent="outline" disabled={busy} onPress={onBack}>
            {t('Tiếp tục trả phòng')}
          </DesktopOverlayClose>
          <Button intent="danger" disabled={busy} onPress={onConfirm}>
            {t('Xác nhận hủy yêu cầu')}
          </Button>
        </>
      }
    >
      <Text>{children}</Text>
      {!!error && <ToastNotice eventKey={error}>{message(requestError(error))}</ToastNotice>}
    </DesktopOverlay>
  );
}
