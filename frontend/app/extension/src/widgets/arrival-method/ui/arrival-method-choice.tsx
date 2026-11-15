import { ChoiceTile, QrCode, Text, UserPen, XStack, YStack } from '@di/ui';
import { translateUi, useUiLanguage } from '@/shared/lib';

interface Props {
  onCode: () => void;
  onManual: () => void;
  /** Why the declaration code cannot be used (a missing permission): the tile stays, disabled, with the reason. */
  codeBlocked?: string | false;
  /** Why details cannot be typed at the desk, as `codeBlocked`. */
  manualBlocked?: string | false;
}

/** The two ways to take a guest's details at the desk: the guest's own declaration, or typed from the documents. */
export function ArrivalMethodChoice({ onCode, onManual, codeBlocked, manualBlocked }: Props) {
  useUiLanguage();
  return (
    <YStack gap={12}>
      <XStack gap={12} role="group" aria-label={translateUi('Chọn cách nhập thông tin khách')}>
        <ChoiceTile
          icon={QrCode}
          title={translateUi('Mã khai báo')}
          description={translateUi('Khách đã khai trước, nhập mã 6 ký tự')}
          disabled={!!codeBlocked}
          onPress={onCode}
        />
        <ChoiceTile
          icon={UserPen}
          title={translateUi('Nhập tay')}
          description={translateUi('Lễ tân gõ thông tin từ giấy tờ')}
          disabled={!!manualBlocked}
          onPress={onManual}
        />
      </XStack>
      {[codeBlocked, manualBlocked].map(
        (reason) =>
          reason && (
            <Text key={reason} muted fontSize={12}>
              {reason}
            </Text>
          ),
      )}
    </YStack>
  );
}
