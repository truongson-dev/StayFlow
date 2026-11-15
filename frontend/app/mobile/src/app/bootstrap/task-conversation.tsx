import { useEffect, type ReactNode, type ComponentProps } from 'react';
import { ScrollView } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  EmptyState,
  MessageSquareText,
  RefreshCw,
} from '@di/ui';
import { channelFeedQueryOptions } from '@repo/entities/conversation';
import { useReadPagesUntil } from '@repo/shared/api';
import { ChannelConversation } from './channel-conversation';
import { useMobileText } from '../../shared/lib';
import type { PlatformRuntime } from '../providers/platform-runtime';

type Props = Omit<ComponentProps<typeof ChannelConversation>, 'dependencies' | 'canVoice'> & {
  dependencies: Omit<ComponentProps<typeof ChannelConversation>['dependencies'], 'channelId'>;
  taskId: string;
  runtime: PlatformRuntime;
  header: ReactNode;
};

/** App composition keeps the task and conversation pages independent in FSD. */
export function TaskConversation({ taskId, runtime, ...props }: Props) {
  const { t, errorText } = useMobileText();
  const { client, sessionScope, accommodationId } = props.dependencies;
  const query = useInfiniteQuery(channelFeedQueryOptions(client, sessionScope, accommodationId, taskId));
  const channel = query.data?.pages.flatMap((page) => page.items).find((item) => item.taskId === taskId);
  const channelId = channel?.id;
  useReadPagesUntil(query, Boolean(channelId));
  useEffect(() => {
    if (!channelId || runtime.getSessionScope() !== sessionScope) return;
    const resource = runtime.communication.channel(accommodationId, channelId);
    resource.startStream();
    return () => {
      void resource.dispose().catch(runtime.reportError);
    };
  }, [runtime, sessionScope, accommodationId, channelId]);
  if (channelId)
    return (
      <ChannelConversation
        {...props}
        key={channelId}
        dependencies={{ ...props.dependencies, channelId }}
        canVoice={false}
        taskConversation
      />
    );
  return (
    <Stack flex={1}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {props.header}
        <Stack padding={14} gap={10}>
          {query.isPending || query.isFetchingNextPage ? (
            <LoadingSkeleton variant="chat" accessibilityLabel={t('Đang tải cuộc trò chuyện')} />
          ) : query.isError ? (
            <>
              <ToastNotice tone="error" eventKey={query.error}>
                {errorText(query.error)}
              </ToastNotice>
              {/* The failed load stays explained, with its retry, after the toast is gone (R7-console-02). */}
              <LoadFailedState message={t('Chưa tải được cuộc trò chuyện.')} onRetry={() => void query.refetch()} />
            </>
          ) : (
            <EmptyState
              icon={<MessageSquareText size={28} color="$primary" />}
              message={t('Chưa có cuộc trò chuyện có thể truy cập.')}
            />
          )}
          {!query.isError && (
            <Button
              intent="ghost"
              fontSize={14}
              gap={6}
              disabled={query.isFetching}
              onPress={() => {
                void query.refetch();
              }}
            >
              <RefreshCw size={16} color="$actionTextThemed" />
              {t('Tải lại trò chuyện')}
            </Button>
          )}
        </Stack>
      </ScrollView>
      <Stack padding={14}>{props.beforeComposer}</Stack>
    </Stack>
  );
}
