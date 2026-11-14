import { useCallback, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Text, ToastNotice, YStack } from '@di/ui';
import { checkoutChatQueryOptions } from '@repo/entities/booking';
import { reservationCheckoutChatQueryOptions } from '@repo/entities/reservation';
import { claimCheckoutChatMutationOptions } from '@repo/features/claim-checkout-chat';
import { claimReservationCheckoutChatMutationOptions } from '@repo/features/claim-reservation-checkout-chat';
import type { SendMessageDependencies } from '@repo/features/send-message';
import { ChannelChat } from '@/widgets/channel-chat';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { translateUi, type NavigationState } from '@/shared/lib';

export type CheckoutChatTarget =
  { kind: 'reservation'; reservationId: string } | { kind: 'booking'; bookingId: string; bookingRoomId: string };

/**
 * Checkout ownership is explicit; a different receptionist's conversation is never taken over. The hotel's
 * administrators (its Owner and managers) still read and answer it, like the guest does.
 */
export function CheckoutChat({
  dependencies: d,
  target,
  actorId,
  administrator,
  canClaim,
  canSend,
  active,
  label,
  onNavigationState,
  openStream,
}: {
  dependencies: Omit<SendMessageDependencies, 'channelId'>;
  target: CheckoutChatTarget;
  actorId: string;
  administrator: boolean;
  canClaim: boolean;
  canSend: boolean;
  active: boolean;
  label: string;
  onNavigationState: (id: string, state: NavigationState) => void;
  openStream?: (channelId: string) => () => void;
}) {
  const queryClient = d.queryClient;
  const reservationId = target.kind === 'reservation' ? target.reservationId : '';
  const bookingScope = {
    ...d,
    bookingId: target.kind === 'booking' ? target.bookingId : '',
    bookingRoomId: target.kind === 'booking' ? target.bookingRoomId : '',
  };
  const reservation = useQuery({
    ...reservationCheckoutChatQueryOptions(d.client, d.sessionScope, d.accommodationId, reservationId),
    enabled: target.kind === 'reservation',
    refetchInterval: 15000,
  });
  const booking = useQuery({
    ...checkoutChatQueryOptions(bookingScope),
    enabled: target.kind === 'booking',
    refetchInterval: 15000,
  });
  const claimReservation = useMutation(
    claimReservationCheckoutChatMutationOptions({ ...d, queryClient, reservationId }),
  );
  const claimBooking = useMutation(claimCheckoutChatMutationOptions({ ...bookingScope, queryClient }));
  const query = target.kind === 'reservation' ? reservation : booking;
  const claim = target.kind === 'reservation' ? claimReservation : claimBooking;
  const chat = query.isError ? undefined : query.data;
  const own = chat?.receptionist.id === actorId;
  const participates = own || administrator;
  const id = target.kind === 'reservation' ? target.reservationId : target.bookingRoomId;
  const report = useCallback((state: NavigationState) => onNavigationState(id, state), [id, onNavigationState]);
  useEffect(() => {
    if (participates && chat) return openStream?.(chat.channelId);
  }, [participates, chat?.channelId, openStream]);
  return (
    <YStack gap={12} role="region" aria-label={label}>
      <Text fontWeight="700">{label}</Text>
      <QueryFeedback
        pending={query.isPending}
        error={query.error}
        failed={translateUi('Chưa tải được hội thoại.')}
        onRetry={() => void query.refetch()}
      />
      {!query.isError && query.isSuccess && !chat && active && canClaim && (
        <>
          <Text muted>
            {translateUi('Nhận phụ trách để khách có thể trao đổi trực tiếp với bạn trong suốt quá trình trả phòng.')}
          </Text>
          <Button disabled={claim.isPending} onPress={() => claim.mutate()}>
            {translateUi('Nhận phụ trách trao đổi')}
          </Button>
        </>
      )}
      {claim.isError && (
        <ToastNotice eventKey={claim.error}>{translateUi('Không nhận được hội thoại. Vui lòng thử lại.')}</ToastNotice>
      )}
      {chat && !own && <Text muted>{translateUi('Lễ tân phụ trách: {0}', chat.receptionist.name)}</Text>}
      {chat && participates && (
        <ChannelChat
          key={chat.channelId}
          dependencies={{ ...d, channelId: chat.channelId }}
          actorId={actorId}
          active={active && !chat.readOnly}
          canSend={canSend && active && !chat.readOnly}
          managedMembership
          acknowledgeMessages
          onNavigationState={report}
        />
      )}
    </YStack>
  );
}
