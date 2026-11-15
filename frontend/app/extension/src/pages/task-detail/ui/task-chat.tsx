import { useEffect } from 'react';
import { translateUi, useUiLanguage } from '@/shared/lib';
import { useQuery } from '@tanstack/react-query';
import { YStack } from '@di/ui';
import { channelsQueryOptions } from '@repo/entities/conversation';
import { type SendMessageDependencies } from '@repo/features/send-message';
import { type NavigationReporter } from '@/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';

import { ChannelChat } from '@/widgets/channel-chat';

type Dependencies = Omit<SendMessageDependencies, 'channelId'>;
export function TaskChat({
  dependencies: d,
  taskId,
  actorId,
  canSend,
  managedMembership = false,
  onNavigationState,
  openStream,
}: {
  dependencies: Dependencies;
  taskId: string;
  actorId: string;
  canSend: boolean;
  /** An administrator who does not hold the request answers in it without joining; the server follows it for the holder. */
  managedMembership?: boolean;
  onNavigationState: NavigationReporter;
  openStream?: (channelId: string) => () => void;
}) {
  useUiLanguage();
  const channels = useQuery({
    ...channelsQueryOptions(d.client, d.sessionScope, d.accommodationId, { taskId }),
    refetchInterval: 30000,
  });
  const channel = channels.data?.items.find((item) => item.taskId === taskId);
  useEffect(() => {
    if (channel && !channels.isError) return openStream?.(channel.id);
  }, [channel?.id, channels.isError, openStream]);
  return (
    <YStack gap="$sm" role="region" aria-label={translateUi('Trao đổi với khách')}>
      <QueryFeedback
        pending={channels.isPending}
        error={channels.error}
        failed={translateUi('Chưa tải được hội thoại.')}
        empty={channels.isSuccess && !channel}
        onRetry={() => void channels.refetch()}
      />
      {channel && !channels.isError && (
        <ChannelChat
          key={channel.id}
          dependencies={{ ...d, channelId: channel.id }}
          actorId={actorId}
          active={channel.active}
          canSend={canSend && channel.active}
          managedMembership={managedMembership}
          onNavigationState={onNavigationState}
        />
      )}
    </YStack>
  );
}
