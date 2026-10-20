import { AppToasts as ToastScope, ToastNotice } from './toast';
import { useEffect, useState } from 'react';
import { AppState, Modal, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Spinner, YStack as Stack, XStack } from 'tamagui';
import { Button } from './button';
import { useMediaLoadBudget } from './media-load-budget';
import { Text } from './typography';
import { useUiText } from '../i18n/use-ui-text';

type VideoAttachmentProps = {
  name: string;
  source: { uri: string; headers?: Record<string, string> };
  thumbnail?: boolean;
  compact?: boolean;
};

function VideoModal({ name, source, onClose }: VideoAttachmentProps & { onClose: () => void }) {
  const t = useUiText();
  const [zoom, setZoom] = useState(1);
  const player = useVideoPlayer({ ...source, useCaching: false }, (instance) => {
    instance.staysActiveInBackground = false;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') player.pause();
    });
    return () => subscription.remove();
  }, [player]);
  function close() {
    player.pause();
    onClose();
  }
  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <ToastScope placement="top">
        <SafeAreaView style={{ flex: 1 }}>
          <Stack flex={1} gap={8} padding={12} backgroundColor="$background">
            <XStack gap={8} alignItems="center">
              <Text flex={1} numberOfLines={1}>
                {name}
              </Text>
              <Button intent="outline" onPress={close}>
                {t('Đóng')}
              </Button>
            </XStack>
            <Stack flex={1} minHeight={0} overflow="hidden">
              <VideoView
                player={player}
                contentFit="contain"
                nativeControls={zoom === 1}
                surfaceType="textureView"
                fullscreenOptions={{ enable: false }}
                allowsPictureInPicture={false}
                accessibilityLabel={name}
                style={{ flex: 1, transform: [{ scale: zoom }] }}
              />
            </Stack>
            {status === 'loading' && <Spinner accessibilityLabel={t('Đang tải video')} />}
            {status === 'error' && (
              <ToastNotice>{t('Không thể phát video này. Đóng rồi mở lại để thử lại.')}</ToastNotice>
            )}
            <XStack gap={8} alignItems="center" justifyContent="center" flexWrap="wrap">
              <Button
                intent="outline"
                disabled={status !== 'readyToPlay'}
                onPress={() => {
                  if (isPlaying) player.pause();
                  else player.play();
                }}
              >
                {isPlaying ? t('Tạm dừng') : t('Phát')}
              </Button>
              <Button
                intent="outline"
                accessibilityLabel={t('Thu nhỏ video')}
                disabled={zoom <= 1}
                onPress={() => setZoom((value) => Math.max(1, value - 0.5))}
              >
                −
              </Button>
              <Button intent="ghost" accessibilityLabel={t('Đặt lại kích thước video')} onPress={() => setZoom(1)}>
                {Math.round(zoom * 100)}%
              </Button>
              <Button
                intent="outline"
                accessibilityLabel={t('Phóng to video')}
                disabled={zoom >= 3}
                onPress={() => setZoom((value) => Math.min(3, value + 0.5))}
              >
                +
              </Button>
            </XStack>
          </Stack>
        </SafeAreaView>
      </ToastScope>
    </Modal>
  );
}

function VideoPreview({
  name,
  source,
  thumbnail,
  compact,
  onExpand,
  onRetry,
}: VideoAttachmentProps & { onExpand: () => void; onRetry: () => void }) {
  const t = useUiText();
  const player = useVideoPlayer({ ...source, useCaching: false }, (instance) => {
    instance.staysActiveInBackground = false;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  // The budget is for the first load: a video that played and then buffers is not a failed load.
  const [ready, setReady] = useState(false);
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (status === 'readyToPlay') setReady(true);
  }, [status]);
  useMediaLoadBudget(ready || status === 'error' || stalled, () => setStalled(true));
  const failed = status === 'error' || stalled;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') player.pause();
    });
    return () => subscription.remove();
  }, [player]);
  return (
    <Stack gap={8}>
      <Pressable
        accessibilityRole={thumbnail ? 'button' : undefined}
        accessibilityLabel={thumbnail ? t('Phát video {0}', name) : undefined}
        onPress={thumbnail ? onExpand : undefined}
      >
        <VideoView
          player={player}
          contentFit="contain"
          nativeControls={!thumbnail}
          pointerEvents={thumbnail ? 'none' : 'auto'}
          surfaceType="textureView"
          fullscreenOptions={{ enable: false }}
          allowsPictureInPicture={false}
          accessibilityLabel={name}
          style={{ width: '100%', height: thumbnail ? undefined : 200, aspectRatio: thumbnail ? 1 : undefined }}
        />
      </Pressable>
      {status === 'loading' && !failed && <Spinner accessibilityLabel={t('Đang tải video')} />}
      {failed ? (
        <ToastNotice action={{ label: t('Thử lại'), onPress: onRetry }}>{t('Không tải được')}</ToastNotice>
      ) : (
        !(compact && thumbnail) && (
          <Button
            intent="link"
            accessibilityLabel={t('Mở toàn màn hình video {0}', name)}
            onPress={() => {
              player.pause();
              onExpand();
            }}
          >
            {thumbnail ? '▶ Video' : t('Toàn màn hình')}
          </Button>
        )
      )}
    </Stack>
  );
}

export function VideoAttachment({ autoLoad = false, ...props }: VideoAttachmentProps & { autoLoad?: boolean }) {
  const [open, setOpen] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  return (
    <>
      {autoLoad ? (
        foreground &&
        !open && (
          <VideoPreview
            key={attempt}
            {...props}
            onExpand={() => setOpen(true)}
            onRetry={() => setAttempt((value) => value + 1)}
          />
        )
      ) : (
        <Button intent="outline" accessibilityLabel={`Xem video ${props.name}`} onPress={() => setOpen(true)}>
          Xem video
        </Button>
      )}
      {foreground && open && <VideoModal {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
