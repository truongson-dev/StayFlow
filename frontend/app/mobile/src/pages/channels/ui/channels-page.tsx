import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { PanResponder, Pressable, RefreshControl, ScrollView } from 'react-native';
import {
  ToastNotice,
  Button,
  ChevronRight,
  InteractionRow,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  SvgAsset,
  Text,
  mobileRadioAsset,
  EmptyState,
} from '@di/ui';
import { channelFeedQueryOptions, type Channel } from '@repo/entities/conversation';
import type { SendMessageDependencies } from '@repo/features/send-message';
import { useReadPagesUntil } from '@repo/shared/api';
import { useMobileText } from '../../../shared/lib';

export function ChannelsPage({
  dependencies,
  taskId,
  activeChannel,
  onOpen,
  onClose,
  onDragMove,
  onDragEnd,
  busy,
  error,
}: {
  dependencies: Omit<SendMessageDependencies, 'channelId'>;
  taskId?: string;
  activeChannel?: Channel;
  onOpen: (channel: Channel) => void;
  onClose: () => void;
  onDragMove: (distance: number) => void;
  onDragEnd: (distance: number, velocity: number) => void;
  busy: boolean;
  error?: string | null;
}) {
  const { t, errorText } = useMobileText();
  const dragHandle = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => onDragMove(gesture.dy),
        onPanResponderRelease: (_, gesture) => onDragEnd(gesture.dy, gesture.vy),
        onPanResponderTerminate: () => onDragEnd(0, 0),
      }),
    [onDragEnd, onDragMove],
  );
  const { client, sessionScope, accommodationId } = dependencies;
  const query = useInfiniteQuery(channelFeedQueryOptions(client, sessionScope, accommodationId, taskId));
  const channels =
    query.data?.pages
      .flatMap((page) => page.items)
      // Q28: a checkout chat the backend lets this viewer read stays listed (QL-CHAT); it opens the chat, never voice.
      .filter((channel) => (taskId ? channel.taskId === taskId : channel.taskId === null)) ?? [];
  // The feed pages over task and checkout chats too, so page one may hold no room at all.
  const reading = useReadPagesUntil(query, channels.length > 0);
  return (
    <Stack
      flex={1}
      minHeight={0}
      backgroundColor="$surfaceWhiteThemed"
      borderTopLeftRadius={22}
      borderTopRightRadius={22}
      overflow="hidden"
    >
      <Pressable
        {...dragHandle.panHandlers}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('Đóng danh sách kênh')}
        accessibilityHint={t('Kéo xuống để đóng drawer')}
        style={{ height: 28, alignItems: 'center', justifyContent: 'center' }}
      >
        <Stack width={48} height={5} borderRadius={3} backgroundColor="$mobileBorderDisabled" />
      </Pressable>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 4, paddingBottom: 14 }}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => {
              if (!busy) void query.refetch();
            }}
          />
        }
      >
        {error && <ToastNotice tone="error">{error}</ToastNotice>}
        {(query.isPending || reading) && <LoadingSkeleton />}
        {query.isError && (
          <ToastNotice
            tone="error"
            eventKey={query.error}
            action={{
              label: t('Tải lại kênh'),
              onPress: () => {
                void query.refetch();
              },
            }}
          >
            {errorText(query.error)}
          </ToastNotice>
        )}
        {query.isError && !query.data && (
          <LoadFailedState message={t('Chưa tải được kênh trò chuyện.')} onRetry={() => void query.refetch()} />
        )}
        {query.isSuccess && !reading && channels.length === 0 && (
          <EmptyState
            icon={<SvgAsset asset={mobileRadioAsset} width={28} height={28} />}
            message={
              query.hasNextPage
                ? t('Chưa có kênh phù hợp trong phần đã tải.')
                : t('Chưa có kênh trò chuyện có thể truy cập.')
            }
          />
        )}
        {channels.map((channel, index) => {
          const active = activeChannel?.id === channel.id;
          return (
            <InteractionRow
              key={channel.id}
              minHeight={56}
              paddingHorizontal={10}
              paddingVertical={8}
              borderRadius={0}
              borderWidth={0}
              borderBottomWidth={index === channels.length - 1 ? 0 : 1}
              borderColor="$operationsCardBorderThemed"
              gap={8}
              alignItems="center"
              disabled={busy || !channel.active}
              accessibilityLabel={t('Mở kênh {0}', channel.name)}
              accessibilityState={{ selected: active, disabled: busy || !channel.active }}
              onPress={() => onOpen(channel)}
              backgroundColor={active ? '$operationsSelectionSurfaceThemed' : '$background'}
            >
              <SvgAsset asset={mobileRadioAsset} width={24} height={24} />
              <Stack flex={1} minWidth={0} gap={2}>
                <Text fontSize={15} lineHeight={18} fontWeight="600" color="$feedText" numberOfLines={1}>
                  {channel.name}
                </Text>
                {channel.description && (
                  <Text fontSize={13} lineHeight={18} color="$feedSecondary" numberOfLines={1}>
                    {channel.description}
                  </Text>
                )}
              </Stack>
              <ChevronRight size={18} color="$feedMeta" />
            </InteractionRow>
          );
        })}
        {query.hasNextPage && !reading && (
          <Button
            intent="outline"
            disabled={query.isFetching || busy}
            onPress={() => {
              void query.fetchNextPage();
            }}
          >
            {query.isFetchingNextPage ? t('Đang tải…') : t('Tải thêm kênh')}
          </Button>
        )}
      </ScrollView>
    </Stack>
  );
}
