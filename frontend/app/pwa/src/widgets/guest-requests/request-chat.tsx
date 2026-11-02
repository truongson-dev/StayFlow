import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Button, Clock, History, UserRound, Text, XStack, YStack, Spinner } from '@di/ui';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import { channelsQueryOptions } from '@repo/entities/conversation';
import { guestRequestPhase, type Task } from '@repo/entities/task';
import { useGuestText } from '@/shared/lib';
import { GuestConversation } from './guest-conversation';
import type {
  DownloadMessageAttachment,
  LoadMessageAttachment,
  SubscribeTaskChannel,
  GuestRequestDependencies,
  RequestChatDraft,
} from './types';

interface RequestChatProps {
  dependencies: GuestRequestDependencies;
  taskId: string;
  taskStatus: Task['status'];
  downloadAttachment: DownloadMessageAttachment;
  loadAttachment: LoadMessageAttachment;
  subscribeChannel: SubscribeTaskChannel;
  active?: boolean;
  initialChatDraft?: RequestChatDraft;
  onChatDraftChange?: (draft: RequestChatDraft) => void;
  onChatPendingChange?: (pending: boolean) => void;
  onVisibilityChange?: (channelId: string, visible: boolean, messageIds?: readonly string[]) => void;
}
export function RequestChat(props: RequestChatProps) {
  const { dependencies: d, taskId, active = true } = props;
  const { t } = useGuestText();
  const channels = useQuery({
    ...channelsQueryOptions(d.client, d.sessionScope, d.accommodationId, { taskId }),
    refetchInterval: 15000,
  });
  const channel = channels.data?.items.find((item) => item.taskId === taskId);
  const phase = guestRequestPhase({ status: props.taskStatus });
  const RecipientIcon = phase === 'waiting' ? Clock : phase === 'assigned' ? UserRound : History;
  return (
    <YStack flex={1} minHeight={0}>
      <XStack
        gap={8}
        alignItems="center"
        padding={8}
        marginHorizontal={8}
        marginTop={4}
        borderRadius="$radius.surface"
        backgroundColor="$subtle"
        flexShrink={0}
      >
        <RecipientIcon size={20} color="$actionTextThemed" aria-hidden />
        <Text fontSize={13} lineHeight={18} color="$actionTextThemed" flex={1} minWidth={0}>
          {phase === 'waiting'
            ? t('Chưa có nhân viên phụ trách')
            : phase === 'assigned'
              ? t('Nhân viên đang phụ trách yêu cầu')
              : t('Yêu cầu đã đóng. Bạn có thể xem lại trao đổi.')}
        </Text>
      </XStack>
      {channels.isPending && <Spinner aria-label={t('Đang tải hội thoại')} />}
      {active && channels.isError && (
        <ToastNotice
          tone="error"
          eventKey={channels.error}
          action={{ label: t('Thử lại'), onPress: () => void channels.refetch() }}
        >
          {t('Chưa tải được hội thoại.')}
        </ToastNotice>
      )}
      {channels.isError && !channels.data && (
        <LoadFailedState message={t('Chưa tải được hội thoại.')} onRetry={() => void channels.refetch()} />
      )}
      {!channels.isPending && !channels.isError && !channel && (
        <YStack flex={1} minHeight={0} padding={16} gap={12} alignItems="center" justifyContent="center">
          {phase === 'waiting' && <ServiceStateIllustration kind="request" compact />}
          <Text fontSize={14} lineHeight={20} muted textAlign="center">
            {phase === 'waiting'
              ? t('Bạn có thể nhắn tin khi có nhân viên phụ trách.')
              : t('Hội thoại chưa sẵn sàng. Vui lòng thử lại sau.')}
          </Text>
          {phase !== 'waiting' && (
            <Button intent="outline" disabled={channels.isFetching} onPress={() => void channels.refetch()}>
              {t('Thử lại')}
            </Button>
          )}
        </YStack>
      )}
      {channel && (
        <GuestConversation
          key={channel.id}
          {...props}
          visible={active}
          channelId={channel.id}
          channelActive={channel.active && phase !== 'completed' && phase !== 'cancelled'}
          assigned={phase === 'assigned'}
        />
      )}
    </YStack>
  );
}
