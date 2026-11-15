import { useState } from 'react';
import { Button, EmptyState, SearchFilterBar, Text, XStack, YStack } from '@di/ui';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import type { BookingSummary } from '@repo/entities/booking';
import { roomTypeCollectionQueryOptions } from '@repo/entities/property';
import type { CheckInStayDependencies } from '@repo/features/check-in-stay';
import { useQuery } from '@tanstack/react-query';
import { formatStayDay, roomTypeLabel, translateCount, translateUi, useUiLanguage } from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { useBookedArrivals } from '../model/use-booked-arrivals';

interface Props {
  dependencies: CheckInStayDependencies;
  timeZone: string;
  /** `property.room_type.read`: the card names the room type; without it only the number of rooms. */
  canReadRoomTypes: boolean;
  /** The desk uses a booking: its first room still awaiting the guests is received. */
  onBooking: (bookingId: string, bookingRoomId: string) => void;
  /** The guest has no booking: the guests are typed as a walk-in. */
  onNew: () => void;
}

/**
 * The first step of "Nhập tay" without a booking room: does the guest already hold a booking? Typing a guest who has
 * one would make a second booking and a second profile, so the desk searches the existing bookings first and receives
 * the guest through the one found.
 */
export function BookedArrivalSearchPage({ dependencies: d, timeZone, canReadRoomTypes, onBooking, onNew }: Props) {
  useUiLanguage();
  const [text, setText] = useState('');
  const arrivals = useBookedArrivals(d, text);
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: canReadRoomTypes });
  const typeName = (id: string) => {
    const type = types.data?.find((item) => item.id === id);
    return type ? roomTypeLabel(type.name) : null;
  };
  const found = arrivals.rows.length > 0;
  return (
    <YStack gap={16}>
      <YStack gap={4}>
        <Text role="heading" aria-level={2} fontSize={20} fontWeight="700">
          {translateUi('Khách đã đặt phòng chưa?')}
        </Text>
        <Text muted fontSize={14}>
          {translateUi('Tìm đặt phòng để khỏi nhập lại thông tin.')}
        </Text>
      </YStack>
      <SearchFilterBar
        value={text}
        onChange={setText}
        searchLabel={translateUi('Mã đặt phòng, tên khách hoặc số điện thoại')}
        clearLabel={translateUi('Xóa tìm kiếm')}
      />
      <QueryFeedback
        pending={arrivals.pending && !found}
        error={arrivals.error}
        failed={translateUi('Chưa tải được đặt phòng.')}
        loaded={found}
        onRetry={arrivals.retry}
      />
      {found && (
        <YStack gap={12}>
          <Text muted fontSize={13}>
            {translateCount('{0} đặt phòng', arrivals.rows.length)}
          </Text>
          {arrivals.rows.map(({ booking, rooms }) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              timeZone={timeZone}
              roomsText={[
                rooms.roomTypeIds.map(typeName).filter(Boolean).join(', '),
                translateCount('{0} phòng', rooms.count),
              ]
                .filter(Boolean)
                .join(' · ')}
              onUse={() => onBooking(booking.id, rooms.bookingRoomId)}
            />
          ))}
          <Button intent="link" alignSelf="center" onPress={onNew}>
            {translateUi('Không phải khách này? Nhập khách mới')}
          </Button>
        </YStack>
      )}
      {arrivals.settled && !found && (
        <EmptyState
          illustration={<OperationsEmptyIllustration kind="search" />}
          title={translateUi('Không tìm thấy đặt phòng')}
          message={translateUi('Khách chưa đặt trước thì nhập mới.')}
          action={{ label: translateUi('Nhập khách mới'), onPress: onNew }}
        />
      )}
    </YStack>
  );
}

function BookingCard({
  booking,
  timeZone,
  roomsText,
  onUse,
}: {
  booking: BookingSummary;
  timeZone: string;
  roomsText: string;
  onUse: () => void;
}) {
  // The guest the stay is received for: the staying guest of a booking made for someone else, else the booker.
  const guest = booking.stayingGuestName || booking.bookerName;
  return (
    <YStack
      gap={8}
      padding={16}
      minWidth={0}
      borderWidth={1}
      borderColor="$borderColor"
      borderRadius="$md"
      backgroundColor="$background"
    >
      <XStack alignItems="baseline" gap={12} minWidth={0}>
        <Text flex={1} minWidth={0} fontSize={16} fontWeight="700">
          {guest || translateUi('Khách chưa có tên')}
        </Text>
        <Text muted fontSize={13} flexShrink={0}>
          {booking.code}
        </Text>
      </XStack>
      <Text muted fontSize={14}>
        {roomsText}
      </Text>
      <Text muted fontSize={14}>
        {formatStayDay(booking.checkIn, timeZone)} → {formatStayDay(booking.checkOut, timeZone)}
      </Text>
      <Button onPress={onUse}>{translateUi('Dùng đặt phòng này')}</Button>
    </YStack>
  );
}
