import { ArrowRight, Button, LoadFailedState, StatusPill, Text, XStack, YStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import {
  bookingRoomStatusLabels,
  tapeGuestLabel,
  type TapeChartSegment,
  type UnassignedRoomList,
} from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { bookingRoomStatusTone, formatDateTime, requestError } from '@/shared/lib';

/**
 * The room stays that still have no room number, whatever the week the board shows: one row per room stay, each
 * opening its booking. The count in the title is the backend's total; the rows are the part it sent.
 */
export function UnassignedRoomsDialog({
  list,
  error,
  timeZone,
  roomTypeName,
  onRetry,
  onOpen,
  onClose,
}: {
  /** The read, or `undefined` while it loads or after it failed. */
  list: UnassignedRoomList | undefined;
  error: unknown;
  timeZone: string;
  roomTypeName: (roomTypeId: string) => string | undefined;
  onRetry: () => void;
  onOpen: (bookingId: string) => void;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const stay = (segment: TapeChartSegment) => {
    const guest = tapeGuestLabel(segment);
    const type = roomTypeName(segment.roomTypeId);
    const period = `${formatDateTime(segment.checkIn, intl, timeZone, false)} – ${formatDateTime(segment.checkOut, intl, timeZone, false)}`;
    return {
      name: guest.name ?? message(guest.missing),
      unnamed: guest.name === null,
      detail: type ? `${type} · ${period}` : period,
    };
  };
  return (
    <ContentDialog
      title={t('Chưa xếp phòng · {0}', list?.total ?? 0)}
      closeLabel={t('Đóng')}
      closePlacement="header"
      maxWidth={620}
      onClose={onClose}
    >
      <Text muted>{t('Các lượt phòng đã đặt nhưng chưa có số phòng.')}</Text>
      {!list ? (
        error ? (
          <LoadFailedState message={message(requestError(error))} onRetry={onRetry} />
        ) : (
          <Text muted>{t('Đang tải lượt phòng chưa xếp…')}</Text>
        )
      ) : list.items.length === 0 ? (
        <Text muted>{t('Không có lượt phòng nào chưa xếp.')}</Text>
      ) : (
        <YStack gap={10} role="list">
          {list.items.map((segment) => {
            const { name, unnamed, detail } = stay(segment);
            return (
              <XStack
                key={segment.bookingRoomId}
                role="listitem"
                alignItems="center"
                flexWrap="wrap"
                gap={12}
                padding={14}
                borderWidth={1}
                borderColor="$borderColor"
                borderRadius={8}
              >
                <YStack flex={1} flexBasis={220} minWidth={0} gap={4}>
                  <XStack alignItems="center" flexWrap="wrap" columnGap={10} rowGap={4}>
                    <Text fontSize={15} fontWeight="700" muted={unnamed}>
                      {name}
                    </Text>
                    <Text fontSize={13} muted>
                      {segment.code}
                    </Text>
                    <StatusPill compact tone={bookingRoomStatusTone(segment.roomStatus)}>
                      {message(bookingRoomStatusLabels[segment.roomStatus])}
                    </StatusPill>
                  </XStack>
                  <Text fontSize={13} muted>
                    {detail}
                  </Text>
                </YStack>
                <Button intent="outline" compactAction gap={8} onPress={() => onOpen(segment.bookingId)}>
                  {t('Mở đặt phòng')}
                  <ArrowRight size={16} strokeWidth={1.5} />
                </Button>
              </XStack>
            );
          })}
        </YStack>
      )}
    </ContentDialog>
  );
}
