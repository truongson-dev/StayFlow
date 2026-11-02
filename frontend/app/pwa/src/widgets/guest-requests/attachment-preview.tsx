import { useEffect, useState } from 'react';
import { ToastNotice, Button, ContentActionCard, Image, Play, Download, Spinner, Text, XStack, YStack } from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import { VideoPreview } from '@di/ui/video-preview.web';
import { useGuestText } from '@/shared/lib';
import type { DownloadMessageAttachment, LoadMessageAttachment } from './types';

/** Authenticated media belongs to this widget; decode failures retain the downloaded source for fallback. */
export function AttachmentPreview({
  channelId,
  messageId,
  attachmentId,
  mediaType,
  filename,
  loadAttachment,
  downloadAttachment,
  height = 160,
  active = true,
  compact = false,
  presentation = 'default',
  tile = false,
}: {
  channelId: string;
  messageId: string;
  attachmentId: string;
  mediaType: string;
  filename: string;
  height?: number;
  active?: boolean;
  compact?: boolean;
  presentation?: 'default' | 'chat';
  tile?: boolean;
  loadAttachment: LoadMessageAttachment;
  downloadAttachment: DownloadMessageAttachment;
}) {
  const { t } = useGuestText();
  const [expanded, setExpanded] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [decodeFailed, setDecodeFailed] = useState(false);
  const [downloadFailure, setDownloadFailure] = useState<unknown>(null);
  const [downloading, setDownloading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const supported = mediaType.startsWith('image/') || mediaType.startsWith('video/');
  useEffect(() => {
    if (!supported) return;
    let disposed = false;
    let release: (() => void) | undefined;
    setLoadFailed(false);
    setDecodeFailed(false);
    setUrl(null);
    void loadAttachment(channelId, messageId, attachmentId)
      .then((result) => {
        if (disposed) result.dispose();
        else {
          release = result.dispose;
          setUrl(result.url);
        }
      })
      .catch(() => {
        if (!disposed) setLoadFailed(true);
      });
    return () => {
      disposed = true;
      release?.();
    };
  }, [supported, channelId, messageId, attachmentId, loadAttachment, attempt]);
  const kind = mediaType.startsWith('image/') ? 'image' : 'video';
  const download = () => {
    setDownloading(true);
    setDownloadFailure(null);
    void downloadAttachment(channelId, messageId, attachmentId, filename)
      .catch(setDownloadFailure)
      .finally(() => setDownloading(false));
  };
  return (
    <YStack gap={8} maxWidth="100%" minWidth={0} width={presentation === 'chat' ? '100%' : undefined} flexShrink={0}>
      {supported && !url && !loadFailed && (
        <YStack height={height} alignItems="center" justifyContent="center">
          <Spinner aria-label={t('Đang tải ảnh / video')} />
        </YStack>
      )}
      {loadFailed && (
        <XStack gap={8} alignItems="center">
          <Text flex={1} fontSize={12} lineHeight={16}>
            {t('Chưa tải được ảnh / video.')}
          </Text>
          <Button intent="outline" onPress={() => setAttempt((value) => value + 1)}>
            {t('Thử lại')}
          </Button>
        </XStack>
      )}
      {decodeFailed && (
        <Text fontSize={12} lineHeight={16}>
          {t('Thiết bị chưa phát được tệp này. Bạn vẫn có thể tải xuống.')}
        </Text>
      )}
      {url &&
        !decodeFailed &&
        (kind === 'video' ? (
          height >= 100 ? (
            <YStack maxWidth={height * 1.5}>
              <VideoPreview url={url} label={t('Video: {0}', filename)} onError={() => setDecodeFailed(true)} />
            </YStack>
          ) : null
        ) : presentation === 'chat' ? (
          <ContentActionCard appearance="plain" accessibilityLabel={t('Xem ảnh')} onPress={() => setExpanded(true)}>
            <YStack width="100%" borderRadius={12} overflow="hidden">
              <img
                src={url}
                alt={filename}
                onError={() => setDecodeFailed(true)}
                style={{
                  display: 'block',
                  width: tile ? '100%' : 'auto',
                  maxWidth: '100%',
                  height: tile ? height : 'auto',
                  maxHeight: height,
                  objectFit: tile ? 'cover' : 'contain',
                }}
              />
            </YStack>
          </ContentActionCard>
        ) : (
          <YStack height={Math.max(48, height)}>
            <ContentActionCard
              appearance="plain"
              density="compact"
              fill
              accessibilityLabel={t('Xem ảnh')}
              onPress={() => setExpanded(true)}
            >
              <Image
                src={url}
                alt={filename}
                width="100%"
                height={Math.max(1, height - 12)}
                objectFit="contain"
                onError={() => setDecodeFailed(true)}
              />
            </ContentActionCard>
          </YStack>
        ))}
      {(!compact || decodeFailed || !supported || kind === 'video') && (
        <XStack gap={8}>
          {supported && (
            <Button
              intent="outline"
              icon={kind === 'video' ? Play : undefined}
              flex={1}
              disabled={!url}
              onPress={() => setExpanded(true)}
            >
              {kind === 'video' ? t('Xem video') : t('Xem ảnh')}
            </Button>
          )}
          <Button
            intent="outline"
            icon={Download}
            iconOnly={compact}
            aria-label={downloading ? t('Đang tải…') : t('Tải xuống')}
            flex={compact ? undefined : 1}
            disabled={downloading}
            onPress={download}
          >
            {compact ? undefined : downloading ? t('Đang tải…') : t('Tải xuống')}
          </Button>
        </XStack>
      )}
      {active && downloadFailure != null && (
        <ToastNotice tone="error" eventKey={downloadFailure} action={{ label: t('Thử tải lại'), onPress: download }}>
          {t('Chưa tải xuống được tệp.')}
        </ToastNotice>
      )}
      {active && expanded && url && (
        <MediaViewer
          name={filename}
          url={url}
          kind={kind}
          closeLabel={t('Đóng xem trước')}
          downloadLabel={t('Tải xuống')}
          zoomInLabel={t('Phóng to')}
          zoomOutLabel={t('Thu nhỏ')}
          errorMessage={decodeFailed ? t('Thiết bị chưa phát được tệp này. Bạn vẫn có thể tải xuống.') : undefined}
          onError={() => setDecodeFailed(true)}
          onClose={() => setExpanded(false)}
        />
      )}
    </YStack>
  );
}
