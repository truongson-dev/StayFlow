import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Text, YStack } from '@di/ui';
import { channelQueryOptions, messageHistoryQueryOptions } from '@repo/entities/conversation';
import { useReadChannelNotifications } from '@repo/features/read-notification';
import type { SendMessageDependencies } from '@repo/features/send-message';
import { ChannelChat } from '@/widgets/channel-chat';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { translateUi, useUiLanguage, type NavigationReporter } from '@/shared/lib';

type Dependencies = Omit<SendMessageDependencies, 'channelId'>;
export function ChannelPage({
  dependencies: d,
  channelId,
  messageId,
  actorId,
  canSend,
  onNavigationState,
  openStream,
}: {
  dependencies: Dependencies;
  channelId: string;
  messageId?: string;
  actorId: string;
  canSend: boolean;
  onNavigationState: NavigationReporter;
  openStream(channelId: string): () => void;
}) {
  useUiLanguage();
  const channel = useQuery(channelQueryOptions(d.client, d.sessionScope, d.accommodationId, channelId));
  useEffect(() => {
    if (channel.isSuccess) return openStream(channelId);
  }, [channel.isSuccess, channelId, openStream]);
  // The open channel reads its message notices, again for each newer message the chat shows (R7-android-05).
  const history = useQuery({ ...messageHistoryQueryOptions({ ...d, channelId }), enabled: false });
  useReadChannelNotifications(d, channelId, channel.isSuccess, history.data?.at(-1)?.id);
  return (
    <YStack gap="$sm">
      <QueryFeedback
        pending={channel.isPending}
        error={channel.error}
        failed={translateUi('Chưa tải được kênh.')}
        onRetry={() => void channel.refetch()}
      />
      {channel.data && !channel.isError && (
        <>
          <Text fontWeight="700">{channel.data.name}</Text>
          <ChannelChat
            key={channelId}
            dependencies={{ ...d, channelId }}
            actorId={actorId}
            messageId={messageId}
            active={channel.data.active}
            managedMembership={Boolean(channel.data.checkoutReservationId)}
            canSend={canSend && channel.data.active}
            onNavigationState={onNavigationState}
          />
        </>
      )}
    </YStack>
  );
}
