import { Button, Text } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import type { TakenBookerPhoneConflict } from '../model/use-taken-booker-phone';

/** The desk resolves a booker phone another guest holds: edit the phone, or use that guest as the booker. */
export function TakenBookerPhoneDialog<T extends object>({
  conflict,
  onCancel,
  onUse,
}: {
  conflict: TakenBookerPhoneConflict<T>;
  onCancel: () => void;
  onUse: (conflict: TakenBookerPhoneConflict<T>) => void;
}) {
  const { t } = useConsoleText();
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('SĐT đã thuộc khách {0}', conflict.taken.guestName)}
      onClose={onCancel}
      footer={
        <>
          <Button intent="outline" onPress={onCancel}>
            {t('Sửa SĐT')}
          </Button>
          <Button onPress={() => onUse(conflict)}>{t('Dùng khách này')}</Button>
        </>
      }
    >
      <Text>
        {t(
          'Số điện thoại này đã có trong hồ sơ khách {0}. Dùng khách này làm người đặt nếu đúng là một người.',
          conflict.taken.guestName,
        )}
      </Text>
    </DesktopOverlay>
  );
}
