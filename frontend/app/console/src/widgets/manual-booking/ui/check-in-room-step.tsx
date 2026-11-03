import { FieldGroup, LoadFailedState, Text, ToastNotice, YStack } from '@di/ui';
import { RadioCardGroup } from '@di/ui/desktop.web';
import type { BookingDetail } from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { CheckInStepHeading } from './check-in-step-parts';

type BookedRoom = BookingDetail['rooms'][number];

/**
 * Step 1: which booked room is being received, when several still are, then which ready room the guest gets. A ready
 * room the booking already holds is one of the cards; choosing it keeps that room.
 */
export function CheckInRoomStep({
  arrivals,
  row,
  roomTypes,
  rooms,
  selectedRoomId,
  holdsUnreadyRoom,
  availability,
  canReadRooms,
  needsConfirming,
  pending,
  onPickBooked,
  onPickRoom,
}: {
  arrivals: readonly BookedRoom[];
  row: BookedRoom | undefined;
  roomTypes: readonly { id: string; name: string }[];
  rooms: readonly { roomId: string; roomCode: string }[];
  selectedRoomId: string;
  /** The booking holds a room that cannot take the guest now. */
  holdsUnreadyRoom: boolean;
  availability: { isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  canReadRooms: boolean;
  needsConfirming: boolean;
  pending: boolean;
  onPickBooked: (bookingRoomId: string) => void;
  onPickRoom: (roomId: string) => void;
}) {
  const { t, message } = useConsoleText();
  const typeName = (roomTypeId: string) => roomTypes.find((type) => type.id === roomTypeId)?.name;
  const held = row?.roomId ? t('Phòng đã xếp cho khách: {0}.', row.roomCode ?? '') : null;
  return (
    <YStack gap={20} minWidth={0}>
      {arrivals.length !== 1 && (
        <FieldGroup name="bookingRoomId" label={t('Phòng trong đặt phòng')} gap={12}>
          <YStack gap={12} minWidth={0}>
            <CheckInStepHeading
              title={t('Nhận phòng nào trong đặt phòng?')}
              helper={arrivals.length > 1 ? t('Đặt phòng còn {0} phòng chờ nhận.', arrivals.length) : undefined}
            />
            {arrivals.length > 1 ? (
              <RadioCardGroup
                label={t('Phòng trong đặt phòng')}
                value={row?.id ?? ''}
                disabled={pending}
                options={arrivals.map((room, index) => ({
                  value: room.id,
                  title: typeName(room.roomTypeId) ?? t('Phòng thứ {0}', index + 1),
                  description: room.roomCode
                    ? t('Phòng thứ {0} · Đã xếp phòng {1}', index + 1, room.roomCode)
                    : t('Phòng thứ {0} · Chưa chọn số phòng', index + 1),
                }))}
                onValueChange={onPickBooked}
              />
            ) : (
              <Text muted>
                {t(needsConfirming ? 'Xác nhận đặt phòng để nhận khách.' : 'Đặt phòng này không còn phòng chờ nhận.')}
              </Text>
            )}
          </YStack>
        </FieldGroup>
      )}
      {row && (
        <FieldGroup name="roomId" label={t('Phòng sẵn sàng')} gap={12}>
          <YStack gap={12} minWidth={0}>
            <CheckInStepHeading
              title={t('Khách sẽ ở phòng nào?')}
              helper={rooms.length > 0 ? t('Các phòng dưới đây đã dọn sạch và đang trống.') : undefined}
            />
            {holdsUnreadyRoom && <Text>{t('Phòng {0} đã xếp cho khách chưa sẵn sàng.', row.roomCode ?? '')}</Text>}
            {rooms.length > 0 && (
              <RadioCardGroup
                large
                label={t('Phòng sẵn sàng')}
                value={selectedRoomId}
                disabled={pending}
                options={rooms.map((room) => ({
                  value: room.roomId,
                  title: room.roomCode,
                  description: typeName(row.roomTypeId),
                }))}
                onValueChange={onPickRoom}
              />
            )}
            {availability.isLoading && <Text>{t('Đang tải…')}</Text>}
            {availability.isError && (
              <>
                <ToastNotice
                  action={{ label: t('Thử lại'), onPress: () => void availability.refetch() }}
                  eventKey={availability.error}
                >
                  {message(requestError(availability.error))}
                </ToastNotice>
                <LoadFailedState
                  message={t('Chưa tải được phòng sẵn sàng.')}
                  onRetry={() => void availability.refetch()}
                />
              </>
            )}
            {!canReadRooms && <Text muted>{t('Bạn chưa có quyền xem phòng sẵn sàng.')}</Text>}
            {rooms.length === 0 && !holdsUnreadyRoom && held && <Text>{held}</Text>}
            {canReadRooms && !availability.isLoading && !availability.isError && rooms.length === 0 && (
              <Text muted>{t('Hiện chưa có phòng nào dọn sạch và đang trống.')}</Text>
            )}
          </YStack>
        </FieldGroup>
      )}
    </YStack>
  );
}
