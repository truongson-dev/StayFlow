import { useEffect, useRef, type ComponentProps } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ToastNotice, Stack } from '@di/ui';
import {
  channelMembershipQueryOptions,
  channelQueryOptions,
  latestMessagesQueryOptions,
} from '@repo/entities/conversation';
import { joinChannelMutationOptions } from '@repo/features/manage-channel-membership';
import { useReadChannelNotifications } from '@repo/features/read-notification';
import { ChannelPage } from '../../pages/channels';
import { useAppForeground, useMobileText } from '../../shared/lib';

/**
 * App owns automatic notification enrollment for both channel and task chat entries, and acknowledges the channel's
 * message notices while it is on screen (R7-android-05).
 */
export function ChannelConversation({
  receiveNotifications = true,
  writesEnabled = true,
  ...props
}: ComponentProps<typeof ChannelPage> & { receiveNotifications?: boolean; writesEnabled?: boolean }) {
  const { t } = useMobileText();
  const d = props.dependencies;
  const channel = useQuery(channelQueryOptions(d.client, d.sessionScope, d.accommodationId, d.channelId));
  const foreground = useAppForeground();
  const enabled = receiveNotifications && foreground && channel.isSuccess && channel.data.active;
  // Observes the page's own read of the newest messages; a newer one while the channel is open is read here too.
  const latest = useQuery({
    ...latestMessagesQueryOptions(d.client, d.queryClient, d.sessionScope, d.accommodationId, d.channelId),
    enabled: false,
  });
  useReadChannelNotifications(
    d,
    d.channelId,
    writesEnabled && foreground && channel.isSuccess,
    latest.data?.items.at(-1)?.id,
  );
  const membership = useQuery({
    ...channelMembershipQueryOptions(d.client, d.sessionScope, d.accommodationId, d.channelId),
    enabled,
    refetchInterval: enabled ? 30000 : false,
    refetchIntervalInBackground: false,
  });
  const join = useMutation(joinChannelMutationOptions(d));
  const attempted = useRef<number | null>(null);
  const { mutate, isPending } = join;
  useEffect(() => {
    if (
      !enabled ||
      !writesEnabled ||
      !membership.isSuccess ||
      membership.data.joined ||
      isPending ||
      attempted.current === membership.dataUpdatedAt
    )
      return;
    attempted.current = membership.dataUpdatedAt;
    mutate();
  }, [
    enabled,
    writesEnabled,
    membership.isSuccess,
    membership.data?.joined,
    membership.dataUpdatedAt,
    isPending,
    mutate,
  ]);
  return (
    <Stack flex={1} minHeight={0}>
      {enabled && (membership.isError || (join.isError && !membership.data?.joined)) && (
        <ToastNotice tone="error" eventKey={membership.error ?? join.error}>
          {t('Chưa kết nối được thông báo tin nhắn. Ứng dụng sẽ tự thử lại.')}
        </ToastNotice>
      )}
      <ChannelPage {...props} sendingEnabled={writesEnabled} />
    </Stack>
  );
}
