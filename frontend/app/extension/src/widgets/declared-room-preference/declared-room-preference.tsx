import type { ComponentRef, Ref } from 'react';
import { Button, Text, YStack } from '@di/ui';
import type { CheckinGroup } from '@repo/entities/guest';
import { translateUi, useUiLanguage } from '@/shared/lib';

/** Keep the guest's preference visible through QR handoff, allocation and final reception. */
export function DeclaredRoomPreference({
  group,
  appearance = 'surface',
  mismatch = false,
  acknowledged = false,
  onAcknowledge,
  acknowledgeRef,
}: {
  group?: CheckinGroup;
  appearance?: 'plain' | 'surface';
  mismatch?: boolean;
  acknowledged?: boolean;
  onAcknowledge?: () => void;
  /** The acknowledge action, for `FieldGroup control` when a form asks for the acknowledgement. */
  acknowledgeRef?: Ref<ComponentRef<typeof Button>>;
}) {
  useUiLanguage();
  if (!group) return null;
  const name = group.preferredRoomTypeName ?? group.roomPreference;
  return (
    <YStack
      gap="$xs"
      flexShrink={0}
      padding={appearance === 'plain' ? 0 : '$md'}
      borderRadius="$md"
      borderWidth={appearance === 'plain' ? 0 : 1}
      borderColor={mismatch ? '$operationsWarningTextThemed' : '$borderColor'}
      backgroundColor={appearance === 'plain' ? 'transparent' : '$surfaceWhiteThemed'}
    >
      <Text fontWeight="600">
        {name
          ? translateUi('Hạng phòng khách mong muốn: {0}', name)
          : translateUi('Khách nhờ lễ tân tư vấn hạng phòng')}
      </Text>
      {mismatch ? (
        <>
          <Text muted>
            {translateUi(
              'Hạng phòng đang xếp khác mong muốn của khách. Trao đổi với khách trước khi xác nhận nhận phòng.',
            )}
          </Text>
          {onAcknowledge && (
            <Button
              ref={acknowledgeRef}
              intent={acknowledged ? 'secondary' : 'outline'}
              aria-pressed={acknowledged}
              onPress={onAcknowledge}
            >
              {translateUi(
                acknowledged ? 'Đã xác nhận chọn hạng phòng khác yêu cầu' : 'Xác nhận chọn hạng phòng khác yêu cầu',
              )}
            </Button>
          )}
        </>
      ) : (
        <Text muted variant="caption">
          {translateUi('Mong muốn khai báo không giữ phòng; lễ tân xác nhận phòng và giá khi nhận khách.')}
        </Text>
      )}
    </YStack>
  );
}
