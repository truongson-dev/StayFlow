import { roomListLabel } from '@/shared/lib';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TaskPreview, Bed, Text, YStack } from '@di/ui';
import { managedReservationCollectionQueryOptions } from '@repo/entities/reservation';
import { bookingListQueryOptions } from '@repo/entities/booking';
import type { HttpClient } from '@repo/shared/api';
import { translateUi } from '@/shared/lib';
import { PageNavigation, QueryFeedback } from '@/widgets/operation-feedback';

/** Pending booking work is not a housekeeping task and remains visible when inspection is disabled. */
export function CheckoutRequests({
  dependencies: d,
  onOpen,
  canReadLegacy = true,
  canReadNative = false,
  onOpenReservation,
  onCountChange,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  onOpen: (bookingId: string) => void;
  canReadLegacy?: boolean;
  canReadNative?: boolean;
  onOpenReservation?: (reservationId: string) => void;
  onCountChange?: (count: number | null) => void;
}) {
  const [page, setPage] = useState(0);
  const query = useQuery({
    ...bookingListQueryOptions(d.client, d.sessionScope, d.accommodationId, { checkoutPending: true, page, size: 10 }),
    enabled: canReadLegacy,
    refetchInterval: 30_000,
  });
  const native = useQuery({
    ...managedReservationCollectionQueryOptions(d.client, d.sessionScope, d.accommodationId, { checkoutPending: true }),
    enabled: canReadNative,
    refetchInterval: 30000,
  });
  // A native room request is already represented by its Reservation. Keep legacy
  // booking workflows visible without listing their native room request twice.
  const nativeBookingIds = new Set((native.data ?? []).flatMap((stay) => (stay.bookingId ? [stay.bookingId] : [])));
  const legacyItems = (query.data?.items ?? []).filter((booking) => !nativeBookingIds.has(booking.id));
  const count =
    (!canReadLegacy || query.isSuccess) && (!canReadNative || native.isSuccess)
      ? (canReadLegacy ? legacyItems.length : 0) + (canReadNative ? (native.data?.length ?? 0) : 0)
      : null;
  useEffect(() => {
    onCountChange?.(count);
  }, [count, onCountChange]);
  return (
    <YStack gap={12}>
      {canReadNative && (
        <>
          <QueryFeedback
            pending={native.isPending}
            error={native.error}
            loaded={!!native.data}
            onRetry={() => void native.refetch()}
          />
          {native.data?.map((stay) => (
            <TaskPreview
              key={stay.id}
              title={translateUi('Yêu cầu trả phòng · {0}', stay.roomCode)}
              icon={<Bed size={24} color="$primary" />}
              metadata={
                <Text muted fontSize={13}>
                  {stay.code} · {stay.roomTypeName}
                </Text>
              }
              status={translateUi('Theo dõi')}
              tone="pending"
              openLabel={translateUi('Xem tiến trình trả phòng {0}', stay.roomCode)}
              onOpen={() => onOpenReservation?.(stay.id)}
            />
          ))}
        </>
      )}
      {canReadLegacy && (
        <>
          <QueryFeedback
            pending={query.isPending}
            error={query.error}
            loaded={!!query.data}
            onRetry={() => void query.refetch()}
          />
          {legacyItems.map((booking) => (
            <TaskPreview
              key={booking.id}
              title={translateUi('Yêu cầu trả phòng · {0}', roomListLabel(booking.roomCodes ?? [], booking.code))}
              icon={<Bed size={24} color="$primary" />}
              metadata={
                <Text muted fontSize={13}>
                  {booking.stayingGuestName || booking.bookerName}
                </Text>
              }
              status={translateUi('Theo dõi')}
              tone="pending"
              openLabel={translateUi('Xem tiến trình trả phòng {0}', booking.code)}
              onOpen={() => onOpen(booking.id)}
            />
          ))}
        </>
      )}
      {canReadLegacy && (page > 0 || query.data?.hasNext) && (
        <PageNavigation page={page} hasNext={query.data?.hasNext ?? false} busy={query.isFetching} onPage={setPage} />
      )}
    </YStack>
  );
}
