import { useCallback, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Badge, Check, Clock, CompactChatAvatar, SuccessMark, Text, XStack, YStack } from '@di/ui';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { hasPermission, isTenantAdministrator, type MyAccess } from '@repo/entities/access';
import { managedReservationQueryOptions, reservationCheckoutQueryOptions } from '@repo/entities/reservation';
import { bookingQueryOptions, checkoutQueryOptions } from '@repo/entities/booking';
import { taskCollectionQueryOptions } from '@repo/entities/task';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { formatStayTime, readableQueryData, translateUi } from '@/shared/lib';
import { CheckoutChat } from './checkout-chat';
import type { SendMessageDependencies } from '@repo/features/send-message';
import type { NavigationReporter, NavigationState } from '@/shared/lib';
import { checkoutChecklist } from '../model/checklist';

export function CheckoutProgressPage({
  dependencies: d,
  id,
  native,
  access,
  timeZone,
  onTask,
  actorId,
  isStaff,
  onNavigationState,
  openStream,
}: {
  dependencies: Omit<SendMessageDependencies, 'channelId'>;
  id: string;
  native: boolean;
  access: MyAccess;
  timeZone: string;
  onTask?: (id: string) => void;
  actorId: string;
  isStaff: boolean;
  onNavigationState: NavigationReporter;
  openStream?: (channelId: string) => () => void;
}) {
  const progress = useQuery({
    ...reservationCheckoutQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: native,
    refetchInterval: 15000,
  });
  const legacy = useQuery({
    ...checkoutQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: !native,
    refetchInterval: 15000,
  });
  const stay = useQuery({
    ...managedReservationQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: native && hasPermission(access, 'reservation.reservation.read'),
  });
  const booking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
    enabled: !native && hasPermission(access, 'booking.booking.read'),
  });
  const tasks = useQuery({
    ...taskCollectionQueryOptions(d),
    enabled: native && hasPermission(access, 'task.task.read'),
    refetchInterval: 15000,
  });
  const room = readableQueryData(stay);
  const origin = useQuery({
    ...checkoutQueryOptions(d.client, d.sessionScope, d.accommodationId, room?.bookingId ?? ''),
    enabled: native && !!room?.bookingId && hasPermission(access, 'booking.stay.check_out'),
    refetchInterval: 15000,
  });
  // A booking ID is only a link. The checkout receipt determines which workflow owns the conversation.
  const bookingCheckout = native ? readableQueryData(origin)?.checkout : readableQueryData(legacy)?.checkout;
  const bookingWorkflow = !!bookingCheckout && !bookingCheckout.finalizedAt;
  const administrator = isTenantAdministrator(access);
  // Staff claim and answer; the hotel's Owner never claims but reads and answers like its managers.
  const canChat = isStaff || administrator;
  const reports = useRef(new Map<string, NavigationState>());
  const reportChat = useCallback(
    (id: string, state: NavigationState) => {
      reports.current.set(id, state);
      onNavigationState({
        dirty: [...reports.current.values()].some((value) => value.dirty),
        pending: [...reports.current.values()].some((value) => value.pending),
      });
    },
    [onNavigationState],
  );
  const originBooking = useQuery({
    ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, room?.bookingId ?? ''),
    enabled: native && !!room?.bookingId && bookingWorkflow && hasPermission(access, 'booking.booking.read'),
  });
  const originRoom = readableQueryData(originBooking)?.rooms.find((item) => item.reservationId === id);
  const nativeValue = readableQueryData(progress);
  const legacyValue = readableQueryData(legacy)?.checkout;
  const value =
    native && !bookingWorkflow
      ? nativeValue
        ? { initiatedAt: nativeValue.initiatedAt, ...nativeValue.progress }
        : null
      : bookingCheckout;
  const booked = readableQueryData(booking);
  const primary =
    room?.occupants.find((person) => person.isPrimary)?.fullName ??
    booked?.stayingGuest?.fullName ??
    booked?.booker.fullName;
  const steps = value ? checkoutChecklist(value) : [];
  const firstPending = steps.findIndex((step) => !step.at);
  const inspectionIds = native
    ? (readableQueryData(tasks) ?? [])
        .filter(
          (task) =>
            task.reservationId === id &&
            task.origin === 'checkout_inspection' &&
            task.status !== 'cancelled_by_reception' &&
            task.status !== 'cancelled_by_guest',
        )
        .map((task) => task.id)
    : (legacyValue?.inspectionTaskIds ?? []);
  const query = native ? (bookingWorkflow ? origin : progress) : legacy;
  const chatReady =
    !native ||
    (stay.isSuccess && (!room?.bookingId || (origin.isSuccess && (!bookingWorkflow || originBooking.isSuccess))));
  return (
    <YStack gap={20} flexShrink={0}>
      <QueryFeedback
        pending={query.isPending}
        error={query.error}
        loaded={!!value}
        onRetry={() => void query.refetch()}
      />
      {!query.isError && value && (
        <>
          <YStack gap={6}>
            <XStack alignItems="center" gap={10} flexWrap="wrap">
              <Text fontSize={21} fontWeight="700">
                {room ? translateUi('Phòng {0}', room.roomCode) : (booked?.code ?? translateUi('Tiến trình trả phòng'))}
              </Text>
              <Badge
                backgroundColor={value.finalizedAt ? '$operationsSuccessSurfaceThemed' : '$subtle'}
                color="$primary"
              >
                {translateUi(value.finalizedAt ? 'Đã hoàn tất' : 'Đang theo dõi')}
              </Badge>
            </XStack>
            {room && <Text muted>{room.roomTypeName}</Text>}
          </YStack>
          {primary && (
            <XStack gap={12} alignItems="center" paddingBottom={20} borderBottomWidth={1} borderColor="$borderColor">
              <CompactChatAvatar name={primary} />
              <YStack flex={1} gap={4}>
                <Text fontWeight="600">{primary}</Text>
                <Text muted fontSize={13}>
                  {room ? translateUi('Đại diện · {0} khách', room.occupants.length) : translateUi('Đại diện')}
                </Text>
              </YStack>
            </XStack>
          )}
          <XStack gap={12} alignItems="center">
            <Text fontWeight="700">{translateUi('Tiến trình')}</Text>
            <Badge color="$primary" backgroundColor="$subtle" borderRadius="$circle">
              {steps.filter((step) => step.at).length}/{steps.length}
            </Badge>
          </XStack>
          <ProgressSteps
            orientation="vertical"
            compact
            label={translateUi('Tiến trình trả phòng')}
            steps={steps.map((step, index) => ({
              id: step.id,
              label: translateUi(step.label),
              icon: step.at ? Check : Clock,
              tone: step.at ? 'done' : index === firstPending ? 'current' : 'upcoming',
              detail: step.at
                ? formatStayTime(step.at, room?.timeZone ?? timeZone)
                : translateUi(step.id === 'inspection' ? 'Đang chờ kết quả' : 'Chưa ghi nhận'),
              action:
                step.id === 'inspection' && onTask && hasPermission(access, 'task.task.read') ? (
                  <YStack alignItems="flex-start">
                    {inspectionIds.map((taskId) => (
                      <Button key={taskId} intent="link" onPress={() => onTask(taskId)}>
                        {translateUi('Xem kiểm phòng')}
                      </Button>
                    ))}
                  </YStack>
                ) : undefined,
            }))}
          />
          {native && canChat && room?.bookingId && (
            <QueryFeedback
              pending={origin.isPending || (bookingWorkflow && originBooking.isPending)}
              error={origin.error ?? (bookingWorkflow ? originBooking.error : null)}
              loaded={chatReady}
              failed={translateUi('Chưa tải được hội thoại.')}
              onRetry={() => {
                void origin.refetch();
                if (bookingWorkflow) void originBooking.refetch();
              }}
            />
          )}
          {chatReady &&
            canChat &&
            hasPermission(access, 'booking.stay.check_out') &&
            hasPermission(access, 'communication.channel.read') &&
            (native ? (
              !bookingWorkflow || originRoom ? (
                <CheckoutChat
                  dependencies={d}
                  target={
                    bookingWorkflow && room?.bookingId
                      ? { kind: 'booking', bookingId: room.bookingId, bookingRoomId: originRoom!.id }
                      : { kind: 'reservation', reservationId: id }
                  }
                  actorId={actorId}
                  administrator={administrator}
                  canClaim={isStaff && !value.finalizedAt}
                  canSend={hasPermission(access, 'communication.message.send')}
                  active={!value.finalizedAt}
                  label={translateUi('Trao đổi trả phòng')}
                  onNavigationState={reportChat}
                  openStream={openStream}
                />
              ) : null
            ) : (
              booked?.rooms
                .filter((item) => item.reservationId && (bookingCheckout || item.checkoutRequestedAt))
                .map((item) => (
                  <CheckoutChat
                    key={item.id}
                    dependencies={d}
                    target={{ kind: 'booking', bookingId: id, bookingRoomId: item.id }}
                    actorId={actorId}
                    administrator={administrator}
                    canClaim={isStaff && item.status === 'IN_HOUSE' && !value.finalizedAt}
                    canSend={hasPermission(access, 'communication.message.send')}
                    active={item.status === 'IN_HOUSE' && !value.finalizedAt}
                    label={translateUi('Trao đổi trả phòng · {0}', item.roomCode ?? item.id)}
                    onNavigationState={reportChat}
                    openStream={openStream}
                  />
                ))
            ))}
          <YStack
            borderTopWidth={1}
            borderColor="$borderColor"
            paddingTop={16}
            gap={8}
            alignItems={value.finalizedAt ? 'center' : 'stretch'}
          >
            {value.finalizedAt ? (
              <>
                <SuccessMark />
                <Text fontWeight="600">{translateUi('Trả phòng hoàn tất')}</Text>
                <Text muted fontSize={13}>
                  {translateUi('Đã được PMS xác nhận.')}
                </Text>
              </>
            ) : (
              <Text muted fontSize={13}>
                {translateUi('Tiến trình cập nhật tự động. Hoàn tất trả phòng được xử lý trên PMS.')}
              </Text>
            )}
          </YStack>
        </>
      )}
      {query.isSuccess && !value && <Text muted>{translateUi('Chưa có yêu cầu trả phòng đang hoạt động.')}</Text>}
    </YStack>
  );
}
