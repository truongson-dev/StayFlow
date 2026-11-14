import type { ReactNode } from 'react';
import { Button, SuccessMark } from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { translateUi } from '@/shared/lib';

/** A screen opened as a dialog over the page it was opened from. */
export function ScreenPopup({
  title,
  arrivalComplete,
  checkoutProgress,
  checkoutInspection,
  pending,
  dirty,
  onBack,
  onClose,
  onBackToProgress,
  children,
}: {
  title: string;
  /** A guest arrival in the dialog was just completed. */
  arrivalComplete: boolean | undefined;
  checkoutProgress: boolean;
  /** The room inspection task of the checkout progress the dialog came from. */
  checkoutInspection: boolean;
  pending: boolean;
  dirty: boolean;
  /** Back within the dialog, when there is a step to go back to. */
  onBack: (() => void) | undefined;
  onClose: () => void;
  onBackToProgress: () => void;
  children: ReactNode;
}) {
  return (
    <ContentDialog
      title={arrivalComplete ? translateUi('Nhận phòng thành công') : title}
      titleLeading={arrivalComplete ? <SuccessMark compact /> : undefined}
      closeLabel={translateUi('Đóng')}
      onClose={onClose}
      closePlacement="header"
      fixedHeader
      maxWidth={arrivalComplete || checkoutProgress || checkoutInspection ? 480 : 680}
      closeDisabled={pending}
      dismissOnOutsidePress={!dirty}
      onBack={!arrivalComplete && onBack ? { label: translateUi('Quay lại'), onPress: onBack } : undefined}
    >
      {children}
      {checkoutProgress && (
        <ContentDialogActions>
          <Button intent="outline" onPress={onClose}>
            {translateUi('Đóng')}
          </Button>
        </ContentDialogActions>
      )}
      {checkoutInspection && (
        <ContentDialogActions>
          <Button intent="outline" onPress={onBackToProgress}>
            {translateUi('Về tiến trình')}
          </Button>
        </ContentDialogActions>
      )}
    </ContentDialog>
  );
}
