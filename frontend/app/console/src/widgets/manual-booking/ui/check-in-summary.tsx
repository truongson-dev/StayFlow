import type { ReactNode } from 'react';
import { Text, XStack, YStack } from '@di/ui';
import { bookingStayGuest, type BookingDetail } from '@repo/entities/booking';
import { formatZonedDate, zonedDate } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Who is arriving: the guest, what they booked and when, above every step of the check-in. */
export function CheckInSummary({
  booking,
  roomTypes,
  today,
  timeZone,
  children,
}: {
  booking: BookingDetail;
  roomTypes: readonly { id: string; name: string }[];
  today: string;
  timeZone: string;
  /** What the booking needs before it can be received, such as confirming a held one. */
  children?: ReactNode;
}) {
  const { t, intl } = useConsoleText();
  const rooms = booking.rooms.filter((room) => room.status !== 'CANCELLED' && room.status !== 'NO_SHOW');
  const names = rooms.flatMap((room) => roomTypes.find((type) => type.id === room.roomTypeId)?.name ?? []);
  const nights = Math.max(0, ...rooms.map((room) => room.nights ?? 0));
  const arrival = formatZonedDate(booking.checkIn, intl, timeZone, false);
  const departure = formatZonedDate(booking.checkOut, intl, timeZone, false);
  return (
    <YStack backgroundColor="$subtle" borderRadius={10} padding={14} gap={4} minWidth={0}>
      <Text fontSize={17} lineHeight={24} fontWeight="700" style={{ overflowWrap: 'anywhere' }}>
        {bookingStayGuest(booking)?.fullName ?? booking.booker.fullName ?? booking.code}
      </Text>
      <Text muted>
        {[...new Set(names), t('{0} phòng', rooms.length), ...(nights ? [t('{0} đêm', nights)] : [])].join(' · ')}
      </Text>
      <Text muted>
        {zonedDate(booking.checkIn, timeZone) === today ? t('Hôm nay {0}', arrival) : arrival} → {departure}
      </Text>
      {children && (
        <XStack alignItems="center" gap={12} flexWrap="wrap" paddingTop={6}>
          {children}
        </XStack>
      )}
    </YStack>
  );
}
