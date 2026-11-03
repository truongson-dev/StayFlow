import { Button, Text } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';

/** Closing a form that holds unsaved input asks first: keep editing, or drop the draft. */
export function DiscardDraftDialog({
  disabled,
  onKeep,
  onDiscard,
}: {
  disabled?: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const { t } = useConsoleText();
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('Bỏ thông tin chưa lưu và đóng?')}
      onClose={onKeep}
      footer={
        <>
          <Button intent="outline" onPress={onKeep}>
            {t('Tiếp tục chỉnh sửa')}
          </Button>
          <Button intent="danger" disabled={disabled} onPress={onDiscard}>
            {t('Bỏ bản nháp')}
          </Button>
        </>
      }
    >
      <Text muted>{t('Thông tin đã nhập trong biểu mẫu sẽ không được lưu.')}</Text>
    </DesktopOverlay>
  );
}
