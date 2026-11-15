import { Button, Text } from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { translateUi } from '@/shared/lib';

/** Asks before leaving a screen with unsaved changes. */
export function LeaveDraftDialog({
  pending,
  onDiscard,
  onKeepEditing,
}: {
  /** The screen is saving; discarding waits. */
  pending: boolean;
  onDiscard: () => void;
  onKeepEditing: () => void;
}) {
  return (
    <ContentDialog
      title={translateUi('Rời bản nháp')}
      closeLabel={translateUi('Đóng')}
      closePlacement="header"
      onClose={onKeepEditing}
    >
      <Text fontSize={14} lineHeight={21} color="$muted">
        {translateUi('Bạn có thay đổi chưa lưu. Rời màn hình và bỏ bản nháp?')}
      </Text>
      <ContentDialogActions>
        <Button intent="danger" disabled={pending} onPress={onDiscard}>
          {translateUi('Bỏ bản nháp')}
        </Button>
      </ContentDialogActions>
      <ContentDialogActions>
        <Button onPress={onKeepEditing}>{translateUi('Tiếp tục chỉnh sửa')}</Button>
      </ContentDialogActions>
    </ContentDialog>
  );
}
