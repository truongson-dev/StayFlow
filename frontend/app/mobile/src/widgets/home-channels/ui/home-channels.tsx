import { useSyncExternalStore } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Card,
  ChevronRight,
  EmptyState,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  SvgAsset,
  Text,
  XStack,
  mobileCommunicationChannelAsset,
} from '@di/ui';
import { channelFeedQueryOptions, isInternalChannel, type Channel } from '@repo/entities/conversation';
import { voiceParticipantsQueryOptions } from '@repo/entities/voice-session';
import type { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import { useReadPagesUntil, type HttpClient } from '@repo/shared/api';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

type Voice = ReturnType<typeof createVoiceParticipation>;
type Dependencies = { client: HttpClient; sessionScope: string; accommodationId: string };
const idle = () => 'idle' as const;
const noSubscription = () => () => undefined;

function ChannelRow({
  channel,
  voice,
  dependencies,
  foreground,
  canReadParticipants,
  busy,
  onOpen,
}: {
  channel: Channel;
  voice?: Voice;
  dependencies: Dependencies;
  foreground: boolean;
  canReadParticipants: boolean;
  busy: boolean;
  onOpen: () => void;
}) {
  const phase = useSyncExternalStore(
    voice?.store.subscribe ?? noSubscription,
    voice ? () => voice.store.getState().phase : idle,
  );
  const { t } = useMobileText();
  const connected = phase === 'connected';
  const { client, sessionScope, accommodationId } = dependencies;
  const participants = useQuery({
    ...voiceParticipantsQueryOptions(client, sessionScope, accommodationId, channel.id),
    enabled: foreground && canReadParticipants && channel.voiceOpen,
    refetchInterval: foreground && canReadParticipants && channel.voiceOpen ? 5000 : false,
    refetchIntervalInBackground: false,
  });
  return (
    <Button
      intent="ghost"
      height="auto"
      minHeight={56}
      padding={12}
      borderRadius={0}
      gap={8}
      disabled={busy}
      onPress={onOpen}
      aria-label={t('Mở kênh {0}', channel.name)}
    >
      <Stack
        width={38}
        height={38}
        borderRadius={8}
        backgroundColor="$mobileActionLink"
        alignItems="center"
        justifyContent="center"
      >
        <SvgAsset asset={mobileCommunicationChannelAsset} width={20} height={20} />
      </Stack>
      <Stack flex={1} minWidth={0} gap={5}>
        <Text textAlign="left" fontSize={12} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
          {channel.name}
        </Text>
        {canReadParticipants && participants.isError && (
          <ToastNotice eventKey={participants.error}>
            {channel.name}: {t('Chưa tải được số người')}
          </ToastNotice>
        )}
        <Text textAlign="left" fontSize={12} lineHeight={18} color="$mobileTextSecondary">
          {!canReadParticipants
            ? channel.voiceOpen
              ? t('Bộ đàm đang mở')
              : t('Bộ đàm đang đóng')
            : !channel.voiceOpen
              ? t('Bộ đàm đang đóng')
              : participants.data
                ? t('{0} người đang ở trong', participants.data.count)
                : participants.isPending
                  ? t('Đang tải số người…')
                  : '—'}
        </Text>
      </Stack>
      <XStack gap={5} alignItems="center" flexShrink={0}>
        <Stack
          width={8}
          height={8}
          borderRadius={4}
          backgroundColor={connected ? '$mobileVoiceOnline' : '$mobileVoiceOffline'}
        />
        <Text fontSize={12} lineHeight={18} color={connected ? '$mobileSuccessStrong' : '$mobileTextSecondary'}>
          {connected
            ? t('Đã kết nối')
            : phase === 'joining' || phase === 'reconnecting'
              ? t('Đang nối…')
              : phase === 'permission'
                ? t('Cần cấp quyền')
                : channel.voiceOpen
                  ? t('Đang mở')
                  : t('Đã đóng')}
        </Text>
      </XStack>
      <ChevronRight size={12} color="$muted" />
    </Button>
  );
}

/** The same compact receptionist channel list is used for every role. */
export function HomeChannels({
  dependencies,
  foreground,
  canReadParticipants,
  activeChannel,
  voice,
  busy,
  onOpen,
  onAll,
}: {
  dependencies: Dependencies;
  foreground: boolean;
  canReadParticipants: boolean;
  activeChannel?: Channel;
  voice?: Voice;
  busy: boolean;
  onOpen: (channel: Channel) => void;
  onAll: () => void;
}) {
  const { t } = useMobileText();
  const { client, sessionScope, accommodationId } = dependencies;
  const query = useInfiniteQuery(channelFeedQueryOptions(client, sessionScope, accommodationId));
  const channels =
    query.data?.pages
      .flatMap((page) => page.items)
      .filter((channel) => isInternalChannel(channel) && channel.active)
      .slice(0, 2) ?? [];
  if (activeChannel?.active && !channels.some((channel) => channel.id === activeChannel.id))
    channels.unshift(activeChannel);
  useReadPagesUntil(query, channels.length >= 2);
  return (
    <Stack gap={8}>
      <XStack gap={8} alignItems="center">
        <Text flex={1} fontSize={15} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
          {t('Kênh liên lạc')}
        </Text>
        <Button intent="ghost" disabled={busy} onPress={onAll}>
          {t('Xem tất cả')}
        </Button>
      </XStack>
      {(query.isPending || query.isFetchingNextPage) && <LoadingSkeleton rows={2} />}
      {query.isError && (
        <ToastNotice
          eventKey={query.error}
          action={{
            label: t('Tải lại kênh liên lạc'),
            onPress: () => {
              void query.refetch();
            },
          }}
        >
          {t('Tải lại kênh liên lạc')}
        </ToastNotice>
      )}
      {query.isError && !channels.length && (
        <LoadFailedState message={t('Chưa tải được kênh liên lạc.')} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && !query.hasNextPage && channels.length === 0 && (
        <EmptyState
          icon={<SvgAsset asset={mobileCommunicationChannelAsset} width={28} height={28} />}
          message={t('Chưa có kênh liên lạc đang hoạt động.')}
        />
      )}
      {channels.length > 0 && (
        <Card borderWidth={1} borderColor="$operationsBorderThemed" $theme-dark={mobileDarkCardFrame}>
          {channels.map((channel, index) => (
            <Stack key={channel.id}>
              {index > 0 && <Stack height={1} marginHorizontal={14} backgroundColor="$borderColor" />}
              <ChannelRow
                channel={channel}
                dependencies={dependencies}
                foreground={foreground}
                canReadParticipants={canReadParticipants}
                voice={activeChannel?.id === channel.id ? voice : undefined}
                busy={busy}
                onOpen={() => onOpen(channel)}
              />
            </Stack>
          ))}
        </Card>
      )}
    </Stack>
  );
}
